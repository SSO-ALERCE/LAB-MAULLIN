// Conexión real con Supabase. Solo usa la clave PÚBLICA (anon); los permisos los imponen RLS y las funciones RPC.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Api, Datos, Parametros, Perfil, RegistroAuditoria } from './tipos';
import { PARAMETROS_POR_DEFECTO } from './tipos';

const DOMINIO = import.meta.env.VITE_DOMINIO_USUARIOS || 'lab-maullin.local';
export const correoDe = (usuario: string) => `${usuario.trim().toLowerCase()}@${DOMINIO}`;

/** Traduce los errores técnicos a mensajes comprensibles. */
function error(e: { message?: string; code?: string } | null): never {
  const m = e?.message ?? 'Error desconocido';
  if (/Invalid login credentials/i.test(m)) throw new Error('Usuario o contraseña incorrectos.');
  if (/banned/i.test(m)) throw new Error('Usuario desactivado. Consulte al Administrador.');
  if (/Failed to fetch|NetworkError|network/i.test(m)) throw new Error('Sin conexión. Revise internet e intente de nuevo.');
  if (/JWT|session/i.test(m)) throw new Error('Su sesión expiró. Vuelva a ingresar.');
  if (/should be different/i.test(m)) throw new Error('La contraseña nueva debe ser distinta de la actual.');
  if (/Password should be/i.test(m)) throw new Error('La contraseña no cumple los requisitos mínimos.');
  throw new Error(m);
}

/** PostgREST entrega como máximo 1000 filas por consulta: se pide por páginas. */
async function todo<T>(sb: SupabaseClient, tabla: string, orden = 'id'): Promise<T[]> {
  const out: T[] = [];
  for (let desde = 0; ; desde += 1000) {
    const { data, error: e } = await sb.from(tabla).select('*').order(orden).range(desde, desde + 999);
    if (e) error(e);
    out.push(...(data as T[]));
    if (!data || data.length < 1000) return out;
  }
}

const num = <T extends object>(filas: T[], campos: (keyof T)[]) =>
  filas.map((f) => { const c = { ...f }; for (const k of campos) if (c[k] !== null && c[k] !== undefined) (c as Record<string, unknown>)[k as string] = Number(c[k]); return c; });

export function crearApiSupabase(): Api {
  const url = import.meta.env.VITE_SUPABASE_URL, clave = import.meta.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !clave) throw new Error('Falta configurar VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY (vea el README).');
  const sb = createClient(url, clave, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'inventario-lab-sesion' } });

  const rpc = async <T = unknown>(fn: string, args: Record<string, unknown>): Promise<T> => {
    const { data, error: e } = await sb.rpc(fn, args);
    if (e) error(e);
    return data as T;
  };
  const perfilDe = async (id: string): Promise<Perfil | null> => {
    const { data, error: e } = await sb.from('perfiles').select('*').eq('id', id).maybeSingle();
    if (e) error(e);
    return data as Perfil | null;
  };
  const funcionAdmin = async (body: Record<string, unknown>): Promise<{ clave?: string }> => {
    const { data, error: e } = await sb.functions.invoke('admin-usuarios', { body });
    if (e) {
      let msg = e.message;
      try { msg = (await (e as { context?: Response }).context?.json())?.error ?? msg; } catch { /* sin cuerpo */ }
      throw new Error(msg);
    }
    return data;
  };

  return {
    modo: 'supabase',
    async sesion() {
      const { data } = await sb.auth.getSession();
      if (!data.session) return null;
      const p = await perfilDe(data.session.user.id);
      if (!p || !p.activo || p.eliminado) { await sb.auth.signOut(); return null; }
      return p;
    },
    async login(usuario, clave) {
      const { data, error: e } = await sb.auth.signInWithPassword({ email: correoDe(usuario), password: clave });
      if (e) error(e);
      const p = await perfilDe(data.user.id);
      if (!p || !p.activo || p.eliminado) { await sb.auth.signOut(); throw new Error('Usuario desactivado. Consulte al Administrador.'); }
      return p;
    },
    async logout() { await sb.auth.signOut(); },
    async cambiarClave(actual, nueva) {
      const { data } = await sb.auth.getUser();
      if (!data.user?.email) throw new Error('Su sesión expiró. Vuelva a ingresar.');
      const v = await sb.auth.signInWithPassword({ email: data.user.email, password: actual });
      if (v.error) throw new Error('La contraseña actual no es correcta.');
      const { error: e } = await sb.auth.updateUser({ password: nueva });
      if (e) error(e);
      await rpc('marcar_clave_cambiada', {});
    },
    async cargar(): Promise<Datos> {
      const [perfiles, categorias, insumos, lotes, destinatarios, movimientos, ocs, ocItems, recepciones, recepcionItems, params] = await Promise.all([
        todo<Perfil>(sb, 'perfiles', 'nombre'), todo(sb, 'categorias'), todo(sb, 'insumos', 'nombre'), todo(sb, 'lotes'),
        todo(sb, 'destinatarios', 'nombre'), todo(sb, 'movimientos'), todo(sb, 'ordenes_compra', 'creado_en'), todo(sb, 'oc_items'),
        todo(sb, 'recepciones', 'creado_en'), todo(sb, 'recepcion_items'), todo<{ clave: string; valor: unknown }>(sb, 'parametros', 'clave'),
      ]);
      const parametros: Parametros = { ...PARAMETROS_POR_DEFECTO };
      for (const p of params) (parametros as unknown as Record<string, unknown>)[p.clave] = p.valor;
      return {
        perfiles, categorias: categorias as Datos['categorias'], lotes: lotes as Datos['lotes'], destinatarios: destinatarios as Datos['destinatarios'],
        insumos: num(insumos as Datos['insumos'], ['stock_minimo', 'precio_unitario']),
        movimientos: num(movimientos as Datos['movimientos'], ['cantidad']),
        ocs: num(ocs as Datos['ocs'], ['monto_total']).reverse(),
        ocItems: num(ocItems as Datos['ocItems'], ['cantidad', 'precio_unitario', 'cantidad_recibida']),
        recepciones: recepciones as Datos['recepciones'],
        recepcionItems: num(recepcionItems as Datos['recepcionItems'], ['cantidad', 'precio_unitario']),
        parametros,
      };
    },
    async auditoria() {
      const { data, error: e } = await sb.from('auditoria').select('*').order('creado_en', { ascending: false }).limit(500);
      if (e) error(e);
      return data as RegistroAuditoria[];
    },
    retiro: (items, destinatarioId, motivo) => rpc<string>('registrar_retiro', { p_items: items, p_destinatario_id: destinatarioId, p_motivo: motivo ?? null }),
    devolucion: (retiroId, cantidad, motivo) => rpc('registrar_devolucion', { p_retiro_id: retiroId, p_cantidad: cantidad, p_motivo: motivo }),
    ingreso: async (d) => {
      await rpc('registrar_ingreso', {
        p_insumo_id: d.insumo_id, p_lote: d.lote, p_vencimiento: d.vencimiento || null, p_cantidad: d.cantidad,
        p_proveedor: d.proveedor || null, p_oc_codigo: d.oc_codigo || null, p_motivo: d.motivo || null,
      });
    },
    toma: (conteos, observacion) => rpc<number>('registrar_toma', { p_conteos: conteos, p_observacion: observacion }),
    baja: (loteId, cantidad, motivo) => rpc('registrar_baja', { p_lote_id: loteId, p_cantidad: cantidad, p_motivo: motivo }),
    revertir: (movId, motivo) => rpc('revertir_movimiento', { p_id: movId, p_motivo: motivo }),
    guardarInsumo: (p) => rpc<string>('guardar_insumo', { p }),
    guardarDestinatario: async (d) => { await rpc('guardar_destinatario', { p_id: d.id ?? null, p_nombre: d.nombre, p_tipo: d.tipo, p_activo: d.activo }); },
    guardarParametros: async (p) => {
      for (const [clave, valor] of Object.entries(p)) await rpc('guardar_parametro', { p_clave: clave, p_valor: valor });
    },
    actualizarPerfil: (id, p) => rpc('actualizar_perfil', { p_id: id, p_nombre: p.nombre, p_cargo: p.cargo, p_rol: p.rol, p_permisos: p.permisos, p_activo: p.activo }),
    crearUsuario: async (d) => (await funcionAdmin({ accion: 'crear', ...d })).clave!,
    restablecerClave: async (id) => (await funcionAdmin({ accion: 'restablecer', id })).clave!,
    eliminarUsuario: async (id) => { await funcionAdmin({ accion: 'eliminar', id }); },
    crearOC: (d) => rpc<string>('crear_orden_compra', {
      p_codigo: d.codigo, p_proveedor: d.proveedor, p_tipo: d.tipo, p_fecha: d.fecha, p_descripcion: d.descripcion, p_items: d.items,
    }),
    recepcion: async (ocId, items, observacion) => { await rpc('registrar_recepcion', { p_oc_id: ocId, p_items: items, p_observacion: observacion }); },
  };
}
