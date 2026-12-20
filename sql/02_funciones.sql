-- =====================================================================
-- 02_funciones.sql · Funciones RPC (SECURITY DEFINER)
-- TODA escritura pasa por estas funciones: validan permisos, son transaccionales
-- (una llamada = una transacción) e impiden el stock negativo.
-- =====================================================================

-- ---------- Ayudas ----------
create or replace function public.perfil_actual() returns public.perfiles
language sql stable security definer set search_path = public as $$
  select * from public.perfiles where id = auth.uid() and activo and not eliminado
$$;

create or replace function public.tiene_permiso(p text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfiles
                  where id = auth.uid() and activo and not eliminado and p = any (permisos))
$$;

create or replace function public.es_usuario_activo() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfiles where id = auth.uid() and activo and not eliminado)
$$;

create or replace function public.exigir(p text) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.tiene_permiso(p) then
    raise exception 'Su usuario no tiene el permiso «%».', p using errcode = '42501';
  end if;
end $$;

create or replace function public.auditar(p_accion text, p_detalle text, p_datos jsonb default null) returns void
language sql security definer set search_path = public as $$
  insert into public.auditoria (usuario_id, accion, detalle, datos) values (auth.uid(), p_accion, p_detalle, p_datos)
$$;

-- Stock de un lote, bloqueando el lote para que dos retiros simultáneos no dejen stock negativo.
create or replace function public.stock_lote_bloqueado(p_lote uuid) returns numeric
language plpgsql security definer set search_path = public as $$
declare v numeric;
begin
  perform 1 from public.lotes where id = p_lote for update;
  if not found then raise exception 'El lote no existe.'; end if;
  select coalesce(sum(cantidad), 0) into v from public.movimientos where lote_id = p_lote;
  return v;
end $$;

-- ---------- Perfil nuevo al crear un usuario en Supabase Auth ----------
-- El rol y los permisos se leen de app_metadata, que solo puede escribir el servidor (nunca el usuario).
create or replace function public.crear_perfil_desde_auth() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  m jsonb := coalesce(new.raw_app_meta_data, '{}'::jsonb);
  v_rol text := coalesce(m ->> 'rol', 'usuario');
  v_perm text[];
begin
  if v_rol not in ('admin', 'bodega', 'usuario') then v_rol := 'usuario'; end if;
  v_perm := case
    when m ? 'permisos' then array(select jsonb_array_elements_text(m -> 'permisos'))
    when v_rol = 'admin' then array['retirar','ingresar','toma','informes','compras','recepcion','etiquetas','admin']
    when v_rol = 'bodega' then array['retirar','ingresar','toma','informes','compras','etiquetas']
    else array['retirar','ingresar'] end;
  insert into public.perfiles (id, usuario, nombre, cargo, rol, permisos)
  values (new.id, lower(split_part(new.email, '@', 1)),
          coalesce(nullif(m ->> 'nombre', ''), split_part(new.email, '@', 1)),
          m ->> 'cargo', v_rol, v_perm)
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists al_crear_usuario on auth.users;
create trigger al_crear_usuario after insert on auth.users
  for each row execute function public.crear_perfil_desde_auth();

-- ---------- Retiro (carro con uno o más lotes) ----------
-- p_items: [{"lote_id": "...", "cantidad": 5}, ...]  · devuelve el N° de comprobante
create or replace function public.registrar_retiro(p_items jsonb, p_destinatario_id int, p_motivo text default null)
returns text language plpgsql security definer set search_path = public as $$
declare
  it jsonb; v_lote uuid; v_cant numeric; v_stock numeric; v_venc date; v_nombre text;
  v_comp text; v_hoy date := (now() at time zone 'America/Santiago')::date;
begin
  perform public.exigir('retirar');
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'El retiro no tiene insumos.'; end if;
  if not exists (select 1 from public.destinatarios where id = p_destinatario_id and activo) then
    raise exception 'Seleccione un destinatario válido.';
  end if;
  v_comp := 'R-' || extract(year from v_hoy)::text || '-' || lpad(nextval('public.comprobante_seq')::text, 5, '0');
  for it in select * from jsonb_array_elements(p_items) loop
    v_lote := (it ->> 'lote_id')::uuid; v_cant := (it ->> 'cantidad')::numeric;
    if v_cant is null or v_cant <= 0 then raise exception 'La cantidad debe ser mayor que cero.'; end if;
    v_stock := public.stock_lote_bloqueado(v_lote);
    select l.vencimiento, i.nombre into v_venc, v_nombre from public.lotes l join public.insumos i on i.id = l.insumo_id where l.id = v_lote;
    if v_venc is not null and v_venc < v_hoy then raise exception '% (lote vencido): no se puede retirar.', v_nombre; end if;
    if v_cant > v_stock then raise exception '%: solo quedan % en el lote.', v_nombre, v_stock; end if;
    insert into public.movimientos (tipo, lote_id, cantidad, usuario_id, destinatario_id, comprobante, motivo)
    values ('retiro', v_lote, -v_cant, auth.uid(), p_destinatario_id, v_comp, nullif(trim(p_motivo), ''));
  end loop;
  return v_comp;
end $$;

-- ---------- Devolución de material no usado ----------
create or replace function public.registrar_devolucion(p_retiro_id bigint, p_cantidad numeric, p_motivo text)
returns void language plpgsql security definer set search_path = public as $$
declare r public.movimientos; v_dev numeric;
begin
  perform public.exigir('retirar');
  select * into r from public.movimientos where id = p_retiro_id and tipo = 'retiro' for update;
  if not found then raise exception 'El retiro no existe.'; end if;
  if r.usuario_id <> auth.uid() and not public.tiene_permiso('toma') then
    raise exception 'Solo quien retiró o el encargado de bodega puede registrar la devolución.';
  end if;
  select coalesce(sum(cantidad), 0) into v_dev from public.movimientos where origen_id = r.id and tipo = 'devolucion';
  if p_cantidad is null or p_cantidad <= 0 or p_cantidad > (-r.cantidad - v_dev) then
    raise exception 'Puede devolver como máximo %.', (-r.cantidad - v_dev);
  end if;
  if length(trim(coalesce(p_motivo, ''))) < 3 then raise exception 'Indique el motivo de la devolución.'; end if;
  insert into public.movimientos (tipo, lote_id, cantidad, usuario_id, destinatario_id, comprobante, motivo, origen_id)
  values ('devolucion', r.lote_id, p_cantidad, auth.uid(), r.destinatario_id, r.comprobante, trim(p_motivo), r.id);
end $$;

-- ---------- Ingreso ----------
create or replace function public.registrar_ingreso(
  p_insumo_id uuid, p_lote text, p_vencimiento date, p_cantidad numeric,
  p_proveedor text default null, p_oc_codigo text default null, p_motivo text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_lote public.lotes; v_oc uuid; v_hoy date := (now() at time zone 'America/Santiago')::date;
begin
  perform public.exigir('ingresar');
  if p_cantidad is null or p_cantidad <= 0 then raise exception 'La cantidad debe ser mayor que cero.'; end if;
  if not exists (select 1 from public.insumos where id = p_insumo_id and activo) then raise exception 'El insumo no existe o está inactivo.'; end if;
  select * into v_lote from public.lotes where insumo_id = p_insumo_id and lote = upper(trim(p_lote));
  if not found then
    if p_vencimiento is null then raise exception 'El lote es nuevo: indique su vencimiento.'; end if;
    if p_vencimiento <= v_hoy then raise exception 'No se puede ingresar un lote vencido.'; end if;
    insert into public.lotes (insumo_id, lote, vencimiento) values (p_insumo_id, upper(trim(p_lote)), p_vencimiento) returning * into v_lote;
  elsif p_vencimiento is not null and v_lote.vencimiento is not null and p_vencimiento <> v_lote.vencimiento then
    raise exception 'El lote % ya existe con vencimiento %: revise la fecha.', v_lote.lote, to_char(v_lote.vencimiento, 'DD-MM-YYYY');
  end if;
  if nullif(trim(p_oc_codigo), '') is not null then
    select id into v_oc from public.ordenes_compra where codigo_mp = upper(trim(p_oc_codigo)) order by creado_en desc limit 1;
  end if;
  insert into public.movimientos (tipo, lote_id, cantidad, usuario_id, oc_id, proveedor, motivo)
  values ('ingreso', v_lote.id, p_cantidad, auth.uid(), v_oc, nullif(trim(p_proveedor), ''),
          concat_ws(' · ', nullif(trim(p_motivo), ''), case when v_oc is null and nullif(trim(p_oc_codigo), '') is not null then 'OC ' || upper(trim(p_oc_codigo)) end));
  return v_lote.id;
end $$;

-- ---------- Toma de inventario ----------
-- p_conteos: [{"lote_id": "...", "contado": 12}, ...]  Crea un ajuste por cada diferencia.
create or replace function public.registrar_toma(p_conteos jsonb, p_observacion text default null)
returns int language plpgsql security definer set search_path = public as $$
declare it jsonb; v_lote uuid; v_cont numeric; v_stock numeric; n int := 0;
begin
  perform public.exigir('toma');
  for it in select * from jsonb_array_elements(p_conteos) loop
    v_lote := (it ->> 'lote_id')::uuid; v_cont := (it ->> 'contado')::numeric;
    if v_cont is null or v_cont < 0 then raise exception 'El conteo no puede ser negativo.'; end if;
    v_stock := public.stock_lote_bloqueado(v_lote);
    if v_cont <> v_stock then
      insert into public.movimientos (tipo, lote_id, cantidad, usuario_id, motivo)
      values ('ajuste', v_lote, v_cont - v_stock, auth.uid(), coalesce(nullif(trim(p_observacion), ''), 'Toma de inventario'));
      n := n + 1;
    end if;
  end loop;
  perform public.auditar('Toma de inventario', n || ' ajustes', jsonb_build_object('lotes', jsonb_array_length(p_conteos)));
  return n;
end $$;

-- ---------- Baja (vencido, roto, contaminado) ----------
create or replace function public.registrar_baja(p_lote_id uuid, p_cantidad numeric, p_motivo text)
returns void language plpgsql security definer set search_path = public as $$
declare v_stock numeric;
begin
  perform public.exigir('toma');
  if length(trim(coalesce(p_motivo, ''))) < 3 then raise exception 'Indique el motivo de la baja.'; end if;
  v_stock := public.stock_lote_bloqueado(p_lote_id);
  if p_cantidad is null or p_cantidad <= 0 or p_cantidad > v_stock then raise exception 'La baja debe estar entre 1 y %.', v_stock; end if;
  insert into public.movimientos (tipo, lote_id, cantidad, usuario_id, motivo) values ('baja', p_lote_id, -p_cantidad, auth.uid(), trim(p_motivo));
end $$;

-- ---------- Reversión (solo Administrador) ----------
create or replace function public.revertir_movimiento(p_id bigint, p_motivo text)
returns void language plpgsql security definer set search_path = public as $$
declare r public.movimientos; v_stock numeric;
begin
  perform public.exigir('admin');
  if length(trim(coalesce(p_motivo, ''))) < 3 then raise exception 'Indique el motivo de la reversión.'; end if;
  select * into r from public.movimientos where id = p_id;
  if not found then raise exception 'El movimiento no existe.'; end if;
  if r.tipo = 'reversion' then raise exception 'Una reversión no se revierte: registre un movimiento nuevo.'; end if;
  if exists (select 1 from public.movimientos where origen_id = p_id and tipo = 'reversion') then raise exception 'Este movimiento ya fue revertido.'; end if;
  v_stock := public.stock_lote_bloqueado(r.lote_id);
  if v_stock - r.cantidad < 0 then raise exception 'No se puede revertir: el lote quedaría con stock negativo (%).', v_stock - r.cantidad; end if;
  insert into public.movimientos (tipo, lote_id, cantidad, usuario_id, destinatario_id, comprobante, motivo, origen_id)
  values ('reversion', r.lote_id, -r.cantidad, auth.uid(), r.destinatario_id, r.comprobante, trim(p_motivo), r.id);
  perform public.auditar('Reversión', 'Movimiento #' || p_id || ': ' || trim(p_motivo));
end $$;

-- ---------- Catálogo (Administrador) ----------
create or replace function public.guardar_insumo(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid := nullif(p ->> 'id', '')::uuid; v_ant public.insumos; v_cod text;
begin
  perform public.exigir('admin');
  if v_id is null then
    v_cod := coalesce(nullif(p ->> 'codigo', ''), 'INS-' || lpad(((select count(*) from public.insumos) + 1)::text, 3, '0'));
    insert into public.insumos (codigo, nombre, categoria_id, unidad, stock_minimo, requiere_frio, precio_unitario)
    values (v_cod, upper(trim(p ->> 'nombre')), nullif(p ->> 'categoria_id', '')::int, coalesce(nullif(p ->> 'unidad', ''), 'unid.'),
            coalesce((p ->> 'stock_minimo')::numeric, 0), coalesce((p ->> 'requiere_frio')::boolean, false), nullif(p ->> 'precio_unitario', '')::numeric)
    returning id into v_id;
    perform public.auditar('Insumo creado', upper(trim(p ->> 'nombre')), p);
  else
    select * into v_ant from public.insumos where id = v_id;
    update public.insumos set
      nombre = coalesce(upper(trim(p ->> 'nombre')), nombre),
      categoria_id = case when p ? 'categoria_id' then nullif(p ->> 'categoria_id', '')::int else categoria_id end,
      unidad = coalesce(nullif(p ->> 'unidad', ''), unidad),
      stock_minimo = coalesce((p ->> 'stock_minimo')::numeric, stock_minimo),
      requiere_frio = coalesce((p ->> 'requiere_frio')::boolean, requiere_frio),
      precio_unitario = case when p ? 'precio_unitario' then nullif(p ->> 'precio_unitario', '')::numeric else precio_unitario end,
      activo = coalesce((p ->> 'activo')::boolean, activo)
    where id = v_id;
    perform public.auditar('Insumo modificado', v_ant.nombre, jsonb_build_object('antes', to_jsonb(v_ant), 'cambios', p));
  end if;
  return v_id;
end $$;

create or replace function public.guardar_destinatario(p_id int, p_nombre text, p_tipo text, p_activo boolean)
returns int language plpgsql security definer set search_path = public as $$
declare v_id int := p_id;
begin
  perform public.exigir('admin');
  if v_id is null then
    insert into public.destinatarios (nombre, tipo, activo) values (trim(p_nombre), p_tipo, coalesce(p_activo, true)) returning id into v_id;
    perform public.auditar('Destinatario creado', trim(p_nombre));
  else
    update public.destinatarios set nombre = trim(p_nombre), tipo = p_tipo, activo = p_activo where id = v_id;
    perform public.auditar('Destinatario modificado', trim(p_nombre) || case when p_activo then '' else ' (inactivo)' end);
  end if;
  return v_id;
end $$;

create or replace function public.guardar_parametro(p_clave text, p_valor jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.exigir('admin');
  insert into public.parametros (clave, valor) values (p_clave, p_valor) on conflict (clave) do update set valor = excluded.valor;
  perform public.auditar('Parámetro', p_clave || ' = ' || p_valor::text);
end $$;

-- ---------- Usuarios (Administrador) ----------
-- Crear usuarios y restablecer contraseñas lo hace la función Edge «admin-usuarios» (necesita la clave de servicio,
-- que vive solo en Supabase). Aquí se editan los datos y permisos del perfil.
create or replace function public.actualizar_perfil(p_id uuid, p_nombre text, p_cargo text, p_rol text, p_permisos text[], p_activo boolean)
returns void language plpgsql security definer set search_path = public as $$
declare v_ant public.perfiles;
begin
  perform public.exigir('admin');
  select * into v_ant from public.perfiles where id = p_id and not eliminado;
  if not found then raise exception 'El usuario no existe.'; end if;
  update public.perfiles set nombre = trim(p_nombre), cargo = nullif(trim(p_cargo), ''), rol = p_rol, permisos = p_permisos, activo = p_activo where id = p_id;
  if not exists (select 1 from public.perfiles where activo and not eliminado and 'admin' = any (permisos)) then
    raise exception 'Debe quedar al menos un Administrador activo.';
  end if;
  perform public.auditar('Permisos', v_ant.usuario || ': ' || array_to_string(p_permisos, ', ') || case when p_activo then '' else ' (desactivado)' end,
                         jsonb_build_object('antes', v_ant.permisos, 'despues', p_permisos));
end $$;

create or replace function public.marcar_clave_cambiada() returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.perfiles set debe_cambiar_clave = false where id = auth.uid();
  perform public.auditar('Cambio de contraseña', 'El usuario cambió su contraseña');
end $$;

-- ---------- Órdenes de compra ----------
-- p_items: [{"insumo_id": "...", "cantidad": 10, "precio_unitario": 1500}, ...]
create or replace function public.crear_orden_compra(p_codigo text, p_proveedor text, p_tipo text, p_fecha date, p_descripcion text, p_items jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid; it jsonb; v_neto numeric := 0;
begin
  perform public.exigir('compras');
  if upper(trim(p_codigo)) !~ '^\d{3,6}-\d{1,6}-[A-Z]{2}\d{2}$' then raise exception 'El N° de OC no tiene el formato de Mercado Público (ej.: 1666-717-TD26).'; end if;
  if exists (select 1 from public.ordenes_compra where codigo_mp = upper(trim(p_codigo)) and estado <> 'historica') then raise exception 'La OC % ya está registrada.', upper(trim(p_codigo)); end if;
  if length(trim(coalesce(p_proveedor, ''))) < 3 then raise exception 'Ingrese el proveedor.'; end if;
  if jsonb_array_length(p_items) = 0 then raise exception 'Agregue al menos un insumo.'; end if;
  insert into public.ordenes_compra (codigo_mp, proveedor, tipo, fecha, estado, descripcion, creada_por)
  values (upper(trim(p_codigo)), trim(p_proveedor), p_tipo, p_fecha, 'emitida', nullif(trim(p_descripcion), ''), auth.uid()) returning id into v_id;
  for it in select * from jsonb_array_elements(p_items) loop
    insert into public.oc_items (oc_id, insumo_id, cantidad, precio_unitario)
    values (v_id, (it ->> 'insumo_id')::uuid, (it ->> 'cantidad')::numeric, (it ->> 'precio_unitario')::numeric);
    v_neto := v_neto + (it ->> 'cantidad')::numeric * (it ->> 'precio_unitario')::numeric;
  end loop;
  update public.ordenes_compra set monto_total = round(v_neto * 1.19) where id = v_id;
  perform public.auditar('Orden de compra', 'OC ' || upper(trim(p_codigo)) || ' · ' || trim(p_proveedor) || ' · $' || round(v_neto * 1.19));
  return v_id;
end $$;

-- Recepción conforme: crea lotes e ingresos, actualiza cantidades recibidas, estado y último precio.
-- p_items: [{"oc_item_id": 1, "cantidad": 10, "lote": "ABC", "vencimiento": "2028-01-31", "precio_unitario": 1500}, ...]
create or replace function public.registrar_recepcion(p_oc_id uuid, p_items jsonb, p_observacion text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_oc public.ordenes_compra; v_rec uuid; it jsonb; oi public.oc_items; v_lote public.lotes; v_ins public.insumos;
  v_cant numeric; v_precio numeric; v_venc date; v_hoy date := (now() at time zone 'America/Santiago')::date; v_total numeric := 0;
begin
  perform public.exigir('recepcion');
  select * into v_oc from public.ordenes_compra where id = p_oc_id for update;
  if not found or v_oc.estado not in ('emitida', 'parcial') then raise exception 'La OC no está pendiente de recepción.'; end if;
  if jsonb_array_length(p_items) = 0 then raise exception 'Indique al menos una cantidad recibida.'; end if;
  insert into public.recepciones (oc_id, usuario_id, observacion) values (p_oc_id, auth.uid(), nullif(trim(p_observacion), '')) returning id into v_rec;
  for it in select * from jsonb_array_elements(p_items) loop
    select * into oi from public.oc_items where id = (it ->> 'oc_item_id')::int and oc_id = p_oc_id for update;
    if not found then raise exception 'Línea de OC inválida.'; end if;
    select * into v_ins from public.insumos where id = oi.insumo_id;
    v_cant := (it ->> 'cantidad')::numeric; v_precio := (it ->> 'precio_unitario')::numeric; v_venc := nullif(it ->> 'vencimiento', '')::date;
    if v_cant is null or v_cant <= 0 or v_cant > oi.cantidad - oi.cantidad_recibida then
      raise exception '%: la cantidad recibida debe estar entre 1 y %.', v_ins.nombre, oi.cantidad - oi.cantidad_recibida;
    end if;
    if v_precio is null or v_precio <= 0 then raise exception '%: ingrese el precio unitario.', v_ins.nombre; end if;
    select * into v_lote from public.lotes where insumo_id = oi.insumo_id and lote = upper(trim(it ->> 'lote'));
    if not found then
      if v_venc is null then raise exception '%: el lote es nuevo, indique su vencimiento.', v_ins.nombre; end if;
      if v_venc <= v_hoy then raise exception '%: no se puede recibir un lote vencido.', v_ins.nombre; end if;
      insert into public.lotes (insumo_id, lote, vencimiento) values (oi.insumo_id, upper(trim(it ->> 'lote')), v_venc) returning * into v_lote;
    end if;
    insert into public.movimientos (tipo, lote_id, cantidad, usuario_id, oc_id, proveedor, motivo)
    values ('ingreso', v_lote.id, v_cant, auth.uid(), p_oc_id, v_oc.proveedor, 'Recepción conforme OC ' || coalesce(v_oc.codigo_mp, ''));
    insert into public.recepcion_items (recepcion_id, insumo_id, lote_id, cantidad, precio_unitario) values (v_rec, oi.insumo_id, v_lote.id, v_cant, v_precio);
    update public.oc_items set cantidad_recibida = cantidad_recibida + v_cant, precio_unitario = v_precio where id = oi.id;
    if v_ins.precio_unitario is distinct from v_precio then
      update public.insumos set precio_unitario = v_precio where id = v_ins.id;
      perform public.auditar('Precio actualizado', v_ins.nombre || ': ' || coalesce(v_ins.precio_unitario::text, 'sin precio') || ' → ' || v_precio || ' (OC ' || v_oc.codigo_mp || ')');
    end if;
    v_total := v_total + v_cant * v_precio;
  end loop;
  update public.ordenes_compra set estado = case when exists (select 1 from public.oc_items where oc_id = p_oc_id and cantidad_recibida < cantidad) then 'parcial' else 'recepcionada' end
   where id = p_oc_id;
  perform public.auditar('Recepción conforme', 'OC ' || v_oc.codigo_mp || ' · $' || round(v_total * 1.19));
  return v_rec;
end $$;
