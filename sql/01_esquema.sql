-- =====================================================================
-- 01_esquema.sql · Inventario de insumos · Laboratorio Clínico, Hospital de Maullín
-- Tablas, vistas y reglas de integridad. Ejecutar primero, en el SQL Editor de Supabase.
-- No guarda datos de pacientes.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- Perfiles (1 por usuario de Supabase Auth) ----------
-- La contraseña NO está aquí: la administra Supabase Auth (con hash).
create table if not exists public.perfiles (
  id                 uuid primary key references auth.users (id) on delete cascade,
  usuario            text not null unique check (usuario ~ '^[a-z0-9._-]{3,30}$'),
  nombre             text not null check (length(trim(nombre)) >= 3),
  cargo              text,
  rol                text not null default 'usuario' check (rol in ('admin', 'bodega', 'usuario')),
  -- Permisos asignables uno a uno. El rol es solo la plantilla inicial.
  permisos           text[] not null default array['retirar', 'ingresar'],
  activo             boolean not null default true,
  eliminado          boolean not null default false,   -- eliminación lógica: conserva el historial
  debe_cambiar_clave boolean not null default true,
  creado_en          timestamptz not null default now(),
  constraint permisos_validos check (permisos <@ array['retirar','ingresar','toma','informes','compras','recepcion','etiquetas','admin'])
);

-- ---------- Catálogo ----------
create table if not exists public.categorias (
  id     serial primary key,
  nombre text not null unique
);

create table if not exists public.insumos (
  id              uuid primary key default gen_random_uuid(),
  codigo          text not null unique,                         -- código corto para etiquetas QR (ej. INS-001)
  nombre          text not null unique check (length(trim(nombre)) >= 2),
  nombre_excel    text,                                         -- nombre original en el Excel de origen
  categoria_id    int references public.categorias (id),
  unidad          text not null default 'unid.',
  stock_minimo    numeric(12,2) not null default 0 check (stock_minimo >= 0),
  requiere_frio   boolean not null default false,
  precio_unitario numeric(14,2) check (precio_unitario is null or precio_unitario >= 0),  -- último precio neto conocido
  activo          boolean not null default true,
  creado_en       timestamptz not null default now()
);

create table if not exists public.lotes (
  id          uuid primary key default gen_random_uuid(),
  insumo_id   uuid not null references public.insumos (id),
  lote        text not null check (length(trim(lote)) >= 1),
  vencimiento date,
  creado_en   timestamptz not null default now(),
  unique (insumo_id, lote)
);

create table if not exists public.destinatarios (
  id     serial primary key,
  nombre text not null unique check (length(trim(nombre)) >= 2),
  tipo   text not null default 'servicio' check (tipo in ('servicio', 'establecimiento')),
  activo boolean not null default true
);

-- ---------- Compras ----------
create table if not exists public.ordenes_compra (
  id              uuid primary key default gen_random_uuid(),
  codigo_mp       text,                       -- N° OC de Mercado Público (ej. 1666-717-TD26)
  n_orden_interna text,
  proveedor       text not null,
  tipo            text,
  fecha           date,
  estado          text not null default 'emitida' check (estado in ('emitida', 'parcial', 'recepcionada', 'historica')),
  descripcion     text,
  monto_total     numeric(14,2) not null default 0,
  creada_por      uuid references public.perfiles (id),
  creado_en       timestamptz not null default now(),
  constraint codigo_mp_formato check (estado = 'historica' or codigo_mp ~ '^\d{3,6}-\d{1,6}-[A-Z]{2}\d{2}$')
);
create unique index if not exists ordenes_compra_codigo_unico on public.ordenes_compra (codigo_mp) where estado <> 'historica';

create table if not exists public.oc_items (
  id                serial primary key,
  oc_id             uuid not null references public.ordenes_compra (id) on delete cascade,
  insumo_id         uuid not null references public.insumos (id),
  cantidad          numeric(12,2) not null check (cantidad > 0),
  precio_unitario   numeric(14,2) not null check (precio_unitario >= 0),
  cantidad_recibida numeric(12,2) not null default 0 check (cantidad_recibida >= 0),
  unique (oc_id, insumo_id),
  check (cantidad_recibida <= cantidad)
);

create table if not exists public.recepciones (
  id          uuid primary key default gen_random_uuid(),
  oc_id       uuid not null references public.ordenes_compra (id),
  usuario_id  uuid not null references public.perfiles (id),
  observacion text,
  creado_en   timestamptz not null default now()
);

create table if not exists public.recepcion_items (
  id              serial primary key,
  recepcion_id    uuid not null references public.recepciones (id),
  insumo_id       uuid not null references public.insumos (id),
  lote_id         uuid not null references public.lotes (id),
  cantidad        numeric(12,2) not null check (cantidad > 0),
  precio_unitario numeric(14,2) not null check (precio_unitario >= 0)
);

-- ---------- Movimientos (inmutables) ----------
-- El stock es SIEMPRE la suma de los movimientos. Un error se corrige con un movimiento inverso.
create table if not exists public.movimientos (
  id              bigserial primary key,
  tipo            text not null check (tipo in ('saldo_inicial', 'ingreso', 'retiro', 'devolucion', 'ajuste', 'baja', 'reversion')),
  lote_id         uuid not null references public.lotes (id),
  cantidad        numeric(12,2) not null check (cantidad <> 0),   -- con signo: + entra, − sale
  usuario_id      uuid references public.perfiles (id),
  destinatario_id int references public.destinatarios (id),
  comprobante     text,                                           -- R-2026-00001 en retiros
  oc_id           uuid references public.ordenes_compra (id),
  proveedor       text,
  motivo          text,
  origen_id       bigint references public.movimientos (id),      -- retiro devuelto o movimiento revertido
  creado_en       timestamptz not null default now(),
  check (tipo <> 'retiro' or (cantidad < 0 and destinatario_id is not null)),
  check (tipo not in ('ingreso', 'saldo_inicial', 'devolucion') or cantidad > 0),
  check (tipo <> 'baja' or cantidad < 0)
);
create index if not exists movimientos_lote on public.movimientos (lote_id);
create index if not exists movimientos_fecha on public.movimientos (creado_en);
create unique index if not exists movimientos_reversion_unica on public.movimientos (origen_id) where tipo = 'reversion';
create sequence if not exists public.comprobante_seq;

-- ---------- Auditoría ----------
create table if not exists public.auditoria (
  id         bigserial primary key,
  usuario_id uuid references public.perfiles (id),
  accion     text not null,
  detalle    text,
  datos      jsonb,
  creado_en  timestamptz not null default now()
);

-- ---------- Parámetros ----------
create table if not exists public.parametros (
  clave text primary key,
  valor jsonb not null
);

-- ---------- Inmutabilidad ----------
create or replace function public.impedir_cambios() returns trigger language plpgsql as $$
begin
  raise exception 'Los registros de % no se modifican ni se borran: registre un movimiento inverso.', tg_table_name;
end $$;

drop trigger if exists movimientos_inmutables on public.movimientos;
create trigger movimientos_inmutables before update or delete on public.movimientos
  for each row execute function public.impedir_cambios();
drop trigger if exists auditoria_inmutable on public.auditoria;
create trigger auditoria_inmutable before update or delete on public.auditoria
  for each row execute function public.impedir_cambios();

-- ---------- Vistas de stock ----------
create or replace view public.stock_por_lote with (security_invoker = true) as
  select l.id as lote_id, l.insumo_id, l.lote, l.vencimiento,
         coalesce(sum(m.cantidad), 0) as stock
    from public.lotes l
    left join public.movimientos m on m.lote_id = l.id
   group by l.id;

create or replace view public.stock_por_insumo with (security_invoker = true) as
  select i.id as insumo_id, i.codigo, i.nombre, c.nombre as categoria, i.unidad, i.stock_minimo, i.activo,
         coalesce(sum(s.stock), 0) as stock,
         min(s.vencimiento) filter (where s.stock > 0) as proximo_vencimiento
    from public.insumos i
    left join public.categorias c on c.id = i.categoria_id
    left join public.stock_por_lote s on s.insumo_id = i.id
   group by i.id, c.nombre;
