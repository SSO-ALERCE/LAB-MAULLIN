// Función Edge «admin-usuarios» (Supabase). Crea usuarios, restablece contraseñas y elimina usuarios.
// Necesita la clave de servicio, que Supabase entrega AUTOMÁTICAMENTE a la función como variable de entorno:
// nunca está en el repositorio ni en el navegador. Solo responde a un Administrador activo.
import { createClient } from 'npm:@supabase/supabase-js@2';

const DOMINIO = Deno.env.get('DOMINIO_USUARIOS') ?? 'lab-maullin.local';
const PERMISOS = ['retirar', 'ingresar', 'toma', 'informes', 'compras', 'recepcion', 'etiquetas', 'admin'];
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const resp = (cuerpo: unknown, estado = 200) => new Response(JSON.stringify(cuerpo), { status: estado, headers: { ...cors, 'Content-Type': 'application/json' } });

/** Clave de servicio que Supabase entrega a la función: la clásica (service_role) o la nueva «secret» (sb_secret_…). */
function claveServicio(): string {
  const clasica = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (clasica) return clasica;
  try {
    const nuevas = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}') as Record<string, string>;
    const clave = nuevas.default ?? Object.values(nuevas)[0];
    if (clave) return clave;
  } catch { /* sigue abajo */ }
  throw new Error('La función no recibió la clave de servicio de Supabase.');
}

/** Contraseña temporal aleatoria (sin caracteres confusos como 0/O o 1/l). */
function claveTemporal() {
  const c = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const r = crypto.getRandomValues(new Uint32Array(12));
  let s = Array.from(r, (n) => c[n % c.length]).join('');
  if (!/\d/.test(s)) s = s.slice(0, -1) + '7';
  return s;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return resp('ok');
  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    const servicio = createClient(url, claveServicio(), { auth: { persistSession: false } });

    // 1. ¿Quién llama? Se valida su sesión y que sea Administrador activo.
    const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '');
    const { data: quien } = await servicio.auth.getUser(token);
    if (!quien.user) return resp({ error: 'Sesión inválida.' }, 401);
    const { data: yo } = await servicio.from('perfiles').select('*').eq('id', quien.user.id).single();
    if (!yo || !yo.activo || yo.eliminado || !yo.permisos.includes('admin')) return resp({ error: 'Solo el Administrador puede administrar usuarios.' }, 403);

    const b = await req.json();
    const auditar = (accion: string, detalle: string) => servicio.from('auditoria').insert({ usuario_id: yo.id, accion, detalle });

    if (b.accion === 'crear') {
      const usuario = String(b.usuario ?? '').trim().toLowerCase();
      if (!/^[a-z0-9._-]{3,30}$/.test(usuario)) return resp({ error: 'El usuario debe tener entre 3 y 30 letras minúsculas o números, sin espacios.' }, 400);
      const rol = ['admin', 'bodega', 'usuario'].includes(b.rol) ? b.rol : 'usuario';
      const permisos = (Array.isArray(b.permisos) ? b.permisos : []).filter((p: string) => PERMISOS.includes(p));
      const clave = claveTemporal();
      const { error } = await servicio.auth.admin.createUser({
        email: `${usuario}@${DOMINIO}`, password: clave, email_confirm: true,
        // app_metadata solo lo puede escribir el servidor: de aquí lee el perfil su rol y permisos.
        app_metadata: { rol, permisos, nombre: String(b.nombre ?? '').trim(), cargo: String(b.cargo ?? '').trim() },
      });
      if (error) return resp({ error: /already/i.test(error.message) ? 'Ese nombre de usuario ya existe.' : error.message }, 400);
      await auditar('Usuario creado', `${usuario} · ${b.nombre} · ${permisos.join(', ')}`);
      return resp({ clave });
    }

    const { data: obj } = await servicio.from('perfiles').select('*').eq('id', b.id).single();
    if (!obj) return resp({ error: 'El usuario no existe.' }, 404);

    if (b.accion === 'restablecer') {
      const clave = claveTemporal();
      const { error } = await servicio.auth.admin.updateUserById(obj.id, { password: clave });
      if (error) return resp({ error: error.message }, 400);
      await servicio.from('perfiles').update({ debe_cambiar_clave: true }).eq('id', obj.id);
      await auditar('Contraseña restablecida', obj.usuario);
      return resp({ clave });
    }

    if (b.accion === 'eliminar') {
      if (obj.id === yo.id) return resp({ error: 'No puede eliminar su propio usuario.' }, 400);
      const { count } = await servicio.from('perfiles').select('id', { count: 'exact', head: true })
        .eq('activo', true).eq('eliminado', false).contains('permisos', ['admin']).neq('id', obj.id);
      if (!count) return resp({ error: 'Debe quedar al menos un Administrador activo.' }, 400);
      // Eliminación lógica: se bloquea el acceso (ban) y se marca el perfil; el historial se conserva.
      const { error } = await servicio.auth.admin.updateUserById(obj.id, { ban_duration: '876000h' });
      if (error) return resp({ error: error.message }, 400);
      await servicio.from('perfiles').update({ eliminado: true, activo: false }).eq('id', obj.id);
      await auditar('Usuario eliminado', `${obj.usuario} · ${obj.nombre}`);
      return resp({ ok: true });
    }
    return resp({ error: 'Acción desconocida.' }, 400);
  } catch (e) {
    return resp({ error: (e as Error).message }, 500);
  }
});
