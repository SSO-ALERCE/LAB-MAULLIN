-- =====================================================================
-- 03_seguridad.sql · RLS activo en TODAS las tablas
-- Lectura: solo usuarios con sesión, activos y no eliminados.
-- Escritura: ninguna política de insert/update/delete → solo a través de las funciones RPC.
-- =====================================================================

do $$
declare t text;
begin
  foreach t in array array['perfiles','categorias','insumos','lotes','destinatarios','ordenes_compra','oc_items',
                           'recepciones','recepcion_items','movimientos','auditoria','parametros'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists lectura on public.%I', t);
    execute format('revoke insert, update, delete, truncate on public.%I from anon, authenticated', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;

create policy lectura on public.perfiles        for select to authenticated using (public.es_usuario_activo() or id = auth.uid());
create policy lectura on public.categorias      for select to authenticated using (public.es_usuario_activo());
create policy lectura on public.insumos         for select to authenticated using (public.es_usuario_activo());
create policy lectura on public.lotes           for select to authenticated using (public.es_usuario_activo());
create policy lectura on public.destinatarios   for select to authenticated using (public.es_usuario_activo());
create policy lectura on public.ordenes_compra  for select to authenticated using (public.es_usuario_activo());
create policy lectura on public.oc_items        for select to authenticated using (public.es_usuario_activo());
create policy lectura on public.recepciones     for select to authenticated using (public.es_usuario_activo());
create policy lectura on public.recepcion_items for select to authenticated using (public.es_usuario_activo());
create policy lectura on public.movimientos     for select to authenticated using (public.es_usuario_activo());
create policy lectura on public.parametros      for select to authenticated using (public.es_usuario_activo());
-- La auditoría solo la ve el Administrador.
create policy lectura on public.auditoria       for select to authenticated using (public.tiene_permiso('admin'));

revoke all on public.stock_por_lote, public.stock_por_insumo from anon;
grant select on public.stock_por_lote, public.stock_por_insumo to authenticated;
revoke all on sequence public.comprobante_seq from anon, authenticated;

-- Funciones: nadie anónimo puede ejecutarlas.
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname in (
              'perfil_actual','tiene_permiso','es_usuario_activo','exigir','auditar','stock_lote_bloqueado','crear_perfil_desde_auth',
              'registrar_retiro','registrar_devolucion','registrar_ingreso','registrar_toma','registrar_baja','revertir_movimiento',
              'guardar_insumo','guardar_destinatario','guardar_parametro','actualizar_perfil','marcar_clave_cambiada',
              'crear_orden_compra','registrar_recepcion','impedir_cambios') loop
    execute format('revoke all on function %s from public, anon', f.sig);
  end loop;
end $$;

grant execute on function
  public.registrar_retiro(jsonb, int, text),
  public.registrar_devolucion(bigint, numeric, text),
  public.registrar_ingreso(uuid, text, date, numeric, text, text, text),
  public.registrar_toma(jsonb, text),
  public.registrar_baja(uuid, numeric, text),
  public.revertir_movimiento(bigint, text),
  public.guardar_insumo(jsonb),
  public.guardar_destinatario(int, text, text, boolean),
  public.guardar_parametro(text, jsonb),
  public.actualizar_perfil(uuid, text, text, text, text[], boolean),
  public.marcar_clave_cambiada(),
  public.crear_orden_compra(text, text, text, date, text, jsonb),
  public.registrar_recepcion(uuid, jsonb, text),
  public.tiene_permiso(text),
  public.es_usuario_activo()
to authenticated;
-- Funciones internas: solo las usan las funciones de arriba.
revoke execute on function public.exigir(text), public.auditar(text, text, jsonb), public.stock_lote_bloqueado(uuid), public.perfil_actual() from authenticated;
