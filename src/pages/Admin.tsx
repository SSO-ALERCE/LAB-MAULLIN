import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { KeyRound, Pencil, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import type { Destinatario, Insumo, Parametros, Perfil, Permiso, Rol, TipoDestinatario } from '../api/tipos';
import { LISTA_PERMISOS, PERMISOS, PERMISOS_POR_ROL, ROLES, TIPOS_DESTINATARIO } from '../api/tipos';
import { EditorInsumo } from '../components/comunes';
import { Aviso, Boton, Campo, Cargando, Entrada, ErrorCaja, Insignia, Modal, Num, Pestanas, Selector, Tabla, Tarjeta, Vacio } from '../components/ui';
import { api, type Inventario, useInventario, useOperacion, useSesion } from '../lib/contexto';
import { fFechaHora, fNum, fPeso, normalizar, sumarDias } from '../lib/formato';
import type { Filtros } from '../lib/informes';
import { consumoPeriodo } from '../lib/informes';
import { FiltrosInforme, VistaInforme } from './Informes';

type Tab = 'usuarios' | 'destinatarios' | 'catalogo' | 'parametros' | 'auditoria';

export default function Admin() {
  const { inv, isLoading, error, refetch } = useInventario();
  const [tab, setTab] = useState<Tab>('usuarios');
  if (isLoading) return <Cargando />;
  if (error || !inv) return <ErrorCaja error={error} reintentar={refetch} />;
  return (
    <div className="space-y-4">
      <Pestanas valor={tab} onCambio={setTab} opciones={[['usuarios', 'Usuarios y permisos'], ['destinatarios', 'Destinatarios'], ['catalogo', 'Catálogo'], ['parametros', 'Parámetros'], ['auditoria', 'Auditoría']]} />
      {tab === 'usuarios' && <Usuarios inv={inv} />}
      {tab === 'destinatarios' && <Destinatarios inv={inv} />}
      {tab === 'catalogo' && <Catalogo inv={inv} />}
      {tab === 'parametros' && <ParametrosForm inv={inv} />}
      {tab === 'auditoria' && <Auditoria inv={inv} />}
    </div>
  );
}

// ---------- Usuarios ----------
function Usuarios({ inv }: { inv: Inventario }) {
  const { perfil } = useSesion();
  const [editar, setEditar] = useState<Perfil | 'nuevo' | null>(null);
  const [clave, setClave] = useState<{ usuario: string; clave: string } | null>(null);
  const [eliminar, setEliminar] = useState<Perfil | null>(null);
  const restablecer = useOperacion((u: Perfil) => api().restablecerClave(u.id).then((c) => ({ usuario: u.usuario, clave: c })), { despues: setClave });
  const lista = inv.perfiles.filter((u) => !u.eliminado).sort((a, b) => a.nombre.localeCompare(b.nombre));
  return (
    <Tarjeta titulo="Usuarios y permisos" acciones={<Boton variante="primario" onClick={() => setEditar('nuevo')}><Plus className="h-5 w-5" />Nuevo usuario</Boton>}>
      <p className="mb-3 text-sm text-grafito-500">Cada persona entra con su propio usuario, así cada retiro queda a su nombre. Las contraseñas las guarda Supabase cifradas; nadie (ni el Administrador) puede verlas, solo restablecerlas.</p>
      {restablecer.error && <Aviso tono="rojo">{restablecer.error.message}</Aviso>}
      <Tabla>
        <thead><tr><th>Usuario</th><th>Nombre</th><th>Cargo</th><th>Perfil base</th><th>Permisos</th><th>Estado</th><th /></tr></thead>
        <tbody>{lista.map((u) => (
          <tr key={u.id}>
            <td className="font-mono">{u.usuario}</td><td className="font-medium">{u.nombre}</td><td>{u.cargo}</td><td>{ROLES[u.rol]}</td>
            <td className="max-w-xs"><div className="flex flex-wrap gap-1">{u.permisos.map((p) => <Insignia key={p} tono={p === 'admin' ? 'acento' : 'gris'}>{p}</Insignia>)}</div></td>
            <td>{u.activo ? <Insignia tono="verde">Activo</Insignia> : <Insignia tono="rojo">Desactivado</Insignia>}{u.debe_cambiar_clave && <div><Insignia tono="ambar">Clave temporal</Insignia></div>}</td>
            <td><div className="flex gap-1">
              <Boton variante="fantasma" onClick={() => setEditar(u)} aria-label={`Editar ${u.usuario}`}><Pencil className="h-4 w-4" />Editar</Boton>
              <Boton variante="fantasma" onClick={() => restablecer.mutate(u)} cargando={restablecer.isPending && restablecer.variables?.id === u.id}><KeyRound className="h-4 w-4" />Restablecer clave</Boton>
              {u.id !== perfil?.id && <Boton variante="fantasma" onClick={() => setEliminar(u)} aria-label={`Eliminar ${u.usuario}`}><Trash2 className="h-4 w-4 text-red-700" /></Boton>}
            </div></td>
          </tr>))}</tbody>
      </Tabla>
      {editar && <EditorUsuario u={editar === 'nuevo' ? null : editar} onCerrar={() => setEditar(null)} onClave={setClave} />}
      {eliminar && <EliminarUsuario u={eliminar} onCerrar={() => setEliminar(null)} />}
      {clave && (
        <Modal titulo="Contraseña temporal" onCerrar={() => setClave(null)} pie={<Boton variante="primario" onClick={() => setClave(null)}>Listo, ya la anoté</Boton>}>
          <p>Entregue esta contraseña en persona a <strong>{clave.usuario}</strong>. Se muestra <strong>una sola vez</strong> y el sistema le pedirá cambiarla al entrar.</p>
          <div className="select-all rounded-xl bg-grafito-100 p-4 text-center font-mono text-2xl tracking-wider dark:bg-grafito-800">{clave.clave}</div>
          <Aviso tono="ambar">No la envíe por correo ni la deje anotada en el computador.</Aviso>
        </Modal>
      )}
    </Tarjeta>
  );
}

function EditorUsuario({ u, onCerrar, onClave }: { u: Perfil | null; onCerrar: () => void; onClave: (c: { usuario: string; clave: string }) => void }) {
  const [f, setF] = useState({ usuario: u?.usuario ?? '', nombre: u?.nombre ?? '', cargo: u?.cargo ?? '', rol: u?.rol ?? ('usuario' as Rol), permisos: u?.permisos ?? PERMISOS_POR_ROL.usuario, activo: u?.activo ?? true });
  const [falta, setFalta] = useState<string | null>(null);
  const op = useOperacion(async () => {
    if (u) { await api().actualizarPerfil(u.id, { nombre: f.nombre.trim(), cargo: f.cargo.trim(), rol: f.rol, permisos: f.permisos, activo: f.activo }); return null; }
    return api().crearUsuario({ usuario: f.usuario.trim().toLowerCase(), nombre: f.nombre.trim(), cargo: f.cargo.trim(), rol: f.rol, permisos: f.permisos });
  }, { ok: u ? 'Usuario actualizado' : 'Usuario creado', despues: (c) => { onCerrar(); if (c) onClave({ usuario: f.usuario.trim().toLowerCase(), clave: c }); } });
  const sugerirUsuario = (nombre: string) => { const p = normalizar(nombre).split(/\s+/).filter(Boolean); return p.length > 1 ? (p[0][0] + p[p.length - 1]).replace(/[^a-z0-9]/g, '') : p[0] ?? ''; };
  const guardar = () => {
    setFalta(null);
    if (!u && !/^[a-z0-9._-]{3,30}$/.test(f.usuario.trim().toLowerCase())) return setFalta('El usuario debe tener entre 3 y 30 letras minúsculas o números, sin espacios ni tildes.');
    if (f.nombre.trim().length < 3) return setFalta('Ingrese el nombre completo.');
    if (!f.permisos.length) return setFalta('Marque al menos un permiso.');
    op.mutate(undefined);
  };
  const toggle = (p: Permiso) => setF({ ...f, permisos: f.permisos.includes(p) ? f.permisos.filter((x) => x !== p) : [...f.permisos, p] });
  return (
    <Modal titulo={u ? `Editar ${u.usuario}` : 'Nuevo usuario'} onCerrar={onCerrar}
      pie={<><Boton onClick={onCerrar}>Cancelar</Boton><Boton variante="primario" cargando={op.isPending} onClick={guardar}>{u ? 'Guardar' : 'Crear y generar clave temporal'}</Boton></>}>
      <Campo etiqueta="Nombre completo"><Entrada value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value, usuario: u || f.usuario ? f.usuario : '' })} onBlur={() => !u && !f.usuario && setF({ ...f, usuario: sugerirUsuario(f.nombre) })} /></Campo>
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo etiqueta="Usuario (para ingresar)" ayuda={u ? 'No se puede cambiar' : 'Ej.: inicial del nombre + apellido'}><Entrada value={f.usuario} disabled={!!u} onChange={(e) => setF({ ...f, usuario: e.target.value.toLowerCase() })} autoCapitalize="none" /></Campo>
        <Campo etiqueta="Profesión o cargo"><Entrada value={f.cargo} list="cargos" onChange={(e) => setF({ ...f, cargo: e.target.value })} /><datalist id="cargos"><option value="Tecnólogo médico" /><option value="TENS" /><option value="Bioquímico" /><option value="Administrativo" /></datalist></Campo>
      </div>
      <Campo etiqueta="Perfil base" ayuda="Al cambiarlo se marcan sus permisos habituales; luego puede ajustarlos uno a uno.">
        <Selector value={f.rol} onChange={(e) => { const r = e.target.value as Rol; setF({ ...f, rol: r, permisos: [...PERMISOS_POR_ROL[r]] }); }}>
          {(Object.keys(ROLES) as Rol[]).map((r) => <option key={r} value={r}>{ROLES[r]}</option>)}
        </Selector>
      </Campo>
      <fieldset className="space-y-1">
        <legend className="mb-1 text-sm font-semibold">Permisos</legend>
        {LISTA_PERMISOS.map((p) => (
          <label key={p} className="flex min-h-10 items-center gap-3"><input type="checkbox" className="h-5 w-5 accent-acento-600" checked={f.permisos.includes(p)} onChange={() => toggle(p)} />{PERMISOS[p]}</label>
        ))}
      </fieldset>
      {u && <label className="flex min-h-10 items-center gap-3"><input type="checkbox" className="h-5 w-5 accent-acento-600" checked={f.activo} onChange={(e) => setF({ ...f, activo: e.target.checked })} />Activo (desmarque para bloquear el acceso temporalmente)</label>}
      {(falta || op.error) && <Aviso tono="rojo">{falta ?? op.error?.message}</Aviso>}
    </Modal>
  );
}

function EliminarUsuario({ u, onCerrar }: { u: Perfil; onCerrar: () => void }) {
  const op = useOperacion(() => api().eliminarUsuario(u.id), { ok: 'Usuario eliminado', despues: onCerrar });
  return (
    <Modal titulo={`Eliminar a ${u.nombre}`} onCerrar={onCerrar}
      pie={<><Boton onClick={onCerrar}>Cancelar</Boton><Boton variante="peligro" cargando={op.isPending} onClick={() => op.mutate(undefined)}>Eliminar usuario</Boton></>}>
      <p><strong>{u.usuario}</strong> ya no podrá ingresar y desaparecerá de la lista. Sus retiros e ingresos anteriores <strong>se conservan</strong> con su nombre, para mantener la trazabilidad.</p>
      {op.error && <Aviso tono="rojo">{op.error.message}</Aviso>}
    </Modal>
  );
}

// ---------- Destinatarios ----------
function Destinatarios({ inv }: { inv: Inventario }) {
  const [editar, setEditar] = useState<Destinatario | 'nuevo' | null>(null);
  const mv = consumoPeriodo(inv, { desde: sumarDias(inv.hoy, -29), hasta: inv.hoy, destino: '' });
  const resumen = (id: number) => {
    const m = mv.filter((x) => x.destinatario_id === id);
    return { entregas: new Set(m.filter((x) => x.tipo === 'retiro').map((x) => x.comprobante)).size, valor: -m.reduce((s, x) => s + x.cantidad * (inv.insumo(inv.lote(x.lote_id)!.insumo_id)!.precio_unitario ?? 0), 0) };
  };
  return (
    <Tarjeta titulo="Destinatarios" acciones={<Boton variante="primario" onClick={() => setEditar('nuevo')}><Plus className="h-5 w-5" />Nuevo destinatario</Boton>}>
      <p className="mb-3 text-sm text-grafito-500">Servicios del hospital y establecimientos externos que reciben material. Un destinatario con entregas no se borra: se desactiva para que no aparezca en los retiros nuevos. Para ver cuánto se envió a cada uno, use la pestaña Auditoría.</p>
      <Tabla>
        <thead><tr><th>Nombre</th><th>Tipo</th><th>Estado</th><th className="!text-right">Entregas 30 días</th><th className="!text-right">Valor 30 días</th><th /></tr></thead>
        <tbody>{[...inv.destinatarios].sort((a, b) => a.tipo.localeCompare(b.tipo) || a.nombre.localeCompare(b.nombre)).map((d) => { const r = resumen(d.id); return (
          <tr key={d.id}><td className="font-medium">{d.nombre}</td><td>{TIPOS_DESTINATARIO[d.tipo]}</td><td>{d.activo ? <Insignia tono="verde">Activo</Insignia> : <Insignia>Inactivo</Insignia>}</td>
            <Num>{fNum(r.entregas)}</Num><Num>{fPeso(r.valor)}</Num><td><Boton variante="fantasma" onClick={() => setEditar(d)}><Pencil className="h-4 w-4" />Editar</Boton></td></tr>); })}</tbody>
      </Tabla>
      {editar && <EditorDestino d={editar === 'nuevo' ? null : editar} onCerrar={() => setEditar(null)} />}
    </Tarjeta>
  );
}

function EditorDestino({ d, onCerrar }: { d: Destinatario | null; onCerrar: () => void }) {
  const [f, setF] = useState({ nombre: d?.nombre ?? '', tipo: d?.tipo ?? ('servicio' as TipoDestinatario), activo: d?.activo ?? true });
  const op = useOperacion(() => api().guardarDestinatario({ id: d?.id, ...f }), { ok: d ? 'Destinatario actualizado' : 'Destinatario creado', despues: onCerrar });
  return (
    <Modal titulo={d ? 'Editar destinatario' : 'Nuevo destinatario'} onCerrar={onCerrar}
      pie={<><Boton onClick={onCerrar}>Cancelar</Boton><Boton variante="primario" disabled={f.nombre.trim().length < 2} cargando={op.isPending} onClick={() => op.mutate(undefined)}>Guardar</Boton></>}>
      <Campo etiqueta="Nombre"><Entrada value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} placeholder="Ej.: CESFAM Maullín o Posta Rural Carelmapu" /></Campo>
      <Campo etiqueta="Tipo"><Selector value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value as TipoDestinatario })}>{(Object.keys(TIPOS_DESTINATARIO) as TipoDestinatario[]).map((t) => <option key={t} value={t}>{TIPOS_DESTINATARIO[t]}</option>)}</Selector></Campo>
      {d && <label className="flex min-h-10 items-center gap-3"><input type="checkbox" className="h-5 w-5 accent-acento-600" checked={f.activo} onChange={(e) => setF({ ...f, activo: e.target.checked })} />Activo</label>}
      {op.error && <Aviso tono="rojo">{op.error.message}</Aviso>}
    </Modal>
  );
}

// ---------- Catálogo ----------
function Catalogo({ inv }: { inv: Inventario }) {
  const [editar, setEditar] = useState<Insumo | 'nuevo' | null>(null);
  const [texto, setTexto] = useState('');
  const lista = inv.insumos.filter((i) => normalizar(i.nombre + i.codigo).includes(normalizar(texto))).sort((a, b) => a.nombre.localeCompare(b.nombre));
  return (
    <Tarjeta titulo="Catálogo de insumos" acciones={<Boton variante="primario" onClick={() => setEditar('nuevo')}><Plus className="h-5 w-5" />Nuevo insumo</Boton>}>
      <Entrada className="mb-3" type="search" placeholder="Buscar…" value={texto} onChange={(e) => setTexto(e.target.value)} aria-label="Buscar en el catálogo" />
      {lista.length ? (
        <Tabla>
          <thead><tr><th>Código</th><th>Nombre</th><th>Categoría</th><th>Unidad</th><th className="!text-right">Mínimo</th><th className="!text-right">Precio neto</th><th className="!text-right">Stock</th><th>Estado</th><th /></tr></thead>
          <tbody>{lista.map((i) => (
            <tr key={i.id} className={i.activo ? '' : 'opacity-60'}>
              <td className="font-mono text-xs">{i.codigo}</td><td className="font-medium">{i.nombre}</td><td>{inv.categoria(i.categoria_id)}</td><td>{i.unidad}</td>
              <Num>{fNum(i.stock_minimo)}</Num><Num>{i.precio_unitario ? fPeso(i.precio_unitario) : '—'}</Num><Num>{fNum(inv.sIns.get(i.id) ?? 0)}</Num>
              <td>{i.activo ? <Insignia tono="verde">Activo</Insignia> : <Insignia>Inactivo</Insignia>}</td>
              <td><Boton variante="fantasma" onClick={() => setEditar(i)}><Pencil className="h-4 w-4" />Editar</Boton></td>
            </tr>))}</tbody>
        </Tabla>
      ) : <Vacio titulo="Sin resultados" />}
      {editar && <EditorInsumo inv={inv} insumo={editar === 'nuevo' ? undefined : editar} onCerrar={() => setEditar(null)} />}
    </Tarjeta>
  );
}

// ---------- Parámetros ----------
function ParametrosForm({ inv }: { inv: Inventario }) {
  const [p, setP] = useState<Parametros>(inv.parametros);
  const op = useOperacion(() => api().guardarParametros(p), { ok: 'Parámetros guardados' });
  const n = (k: keyof Parametros, min: number, max: number) => (
    <Entrada type="number" min={min} max={max} value={p[k] as number} onChange={(e) => setP({ ...p, [k]: Math.min(max, Math.max(min, Number(e.target.value))) })} />
  );
  return (
    <Tarjeta titulo="Parámetros">
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo etiqueta="Cierre de sesión por inactividad (minutos)" ayuda="Entre 5 y 240">{n('inactividad_min', 5, 240)}</Campo>
        <Campo etiqueta="Meses de cobertura para sugerir compras" ayuda="Stock que debería alcanzar, según el consumo">{n('meses_cobertura', 1, 12)}</Campo>
        <Campo etiqueta="Días para marcar «por vencer»" ayuda="Se muestra en ámbar">{n('dias_por_vencer', 7, 365)}</Campo>
        <Campo etiqueta="Establecimiento (membrete)"><Entrada value={p.establecimiento} onChange={(e) => setP({ ...p, establecimiento: e.target.value })} /></Campo>
        <Campo etiqueta="Unidad (membrete)"><Entrada value={p.unidad} onChange={(e) => setP({ ...p, unidad: e.target.value })} /></Campo>
      </div>
      {op.error && <div className="mt-3"><Aviso tono="rojo">{op.error.message}</Aviso></div>}
      <Boton variante="primario" className="mt-4" cargando={op.isPending} onClick={() => op.mutate(undefined)}>Guardar parámetros</Boton>
    </Tarjeta>
  );
}

// ---------- Auditoría ----------
function Auditoria({ inv }: { inv: Inventario }) {
  const [f, setF] = useState<Filtros>({ desde: sumarDias(inv.hoy, -29), hasta: inv.hoy, destino: '' });
  const q = useQuery({ queryKey: ['auditoria'], queryFn: () => api().auditoria() });
  return (
    <div className="space-y-4">
      <Tarjeta titulo={<span className="flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-acento-600" />Material entregado por destinatario</span>}>
        <div className="space-y-4"><FiltrosInforme inv={inv} f={f} setF={setF} /><VistaInforme inv={inv} tipo="dest" f={f} setF={setF} /></div>
      </Tarjeta>
      <Tarjeta titulo="Registro de cambios" acciones={<Boton variante="fantasma" onClick={() => q.refetch()}>Actualizar</Boton>}>
        {q.isLoading ? <Cargando /> : q.error ? <ErrorCaja error={q.error} reintentar={() => q.refetch()} /> : q.data?.length ? (
          <Tabla>
            <thead><tr><th>Fecha</th><th>Usuario</th><th>Acción</th><th>Detalle</th></tr></thead>
            <tbody>{q.data.map((a) => <tr key={a.id}><td className="whitespace-nowrap">{fFechaHora(a.creado_en)}</td><td>{inv.perfilDe(a.usuario_id)?.nombre ?? 'Sistema'}</td><td className="font-medium">{a.accion}</td><td className="max-w-md">{a.detalle}</td></tr>)}</tbody>
          </Tabla>
        ) : <Vacio titulo="Sin registros todavía" />}
      </Tarjeta>
    </div>
  );
}
