// Modo demostración (npm run dev:mock): todo vive en el navegador (localStorage), sin Supabase.
// Replica las mismas reglas que las funciones RPC del servidor para poder probar la app sin conexión.
// NO guarda contraseñas: en modo demostración se acepta cualquier contraseña de 4 o más caracteres.
// Datos de partida: src/api/semilla.json (generado por el importador desde el Excel real; NO se sube a GitHub).
// Si no existe, se usan datos ficticios de ejemplo (semilla.ejemplo.json), que sí están en el repositorio.
const semillas = import.meta.glob<{ default: unknown }>('./semilla*.json', { eager: true });
const semilla = (semillas['./semilla.json'] ?? semillas['./semilla.ejemplo.json']).default;
import type {
  Api, Datos, Movimiento, Perfil, Permiso, RegistroAuditoria,
} from './tipos';
import { PARAMETROS_POR_DEFECTO, PERMISOS_POR_ROL, RE_OC } from './tipos';
import { hoy, sumarDias } from '../lib/formato';
import { stockPorLote } from '../lib/stock';

const CLAVE = 'inventario-lab-demo-v1';
const SESION = 'inventario-lab-demo-sesion';

interface Estado extends Datos { auditoria: RegistroAuditoria[]; seq: number }

const espera = () => new Promise((r) => setTimeout(r, 120));

function usuariosDemo(): Perfil[] {
  const u = (id: string, usuario: string, nombre: string, cargo: string, rol: Perfil['rol'], cambiar = false): Perfil =>
    ({ id, usuario, nombre, cargo, rol, permisos: [...PERMISOS_POR_ROL[rol]], activo: true, eliminado: false, debe_cambiar_clave: cambiar });
  return [
    u('u1', 'yobreque', 'Yasna Obreque', 'Tecnólogo médico', 'admin'),
    u('u2', 'cdiaz', 'Carla Diaz', 'Tecnólogo médico', 'usuario', true),
    u('u3', 'esandoval', 'Ernesto Sandoval', 'Tecnólogo médico', 'usuario'),
    u('u4', 'paguila', 'Patricia Aguila', 'TENS', 'usuario'),
    u('u5', 'ksoto', 'Katerine Soto', 'TENS', 'usuario'),
  ];
}

/** Genera un historial de retiros simulado (últimos 120 días) para que informes y sugerencias tengan datos. */
function historialSimulado(d: Datos): Movimiento[] {
  let s = 20261219;
  const azar = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const st = stockPorLote(d.movimientos);
  const out: Movimiento[] = [];
  let id = d.movimientos.length, comp = 0;
  const h = hoy();
  const usuarios = ['u2', 'u3', 'u4', 'u5', 'u1'];
  const destinos = d.destinatarios.filter((x) => x.activo).map((x) => x.id);
  const candidatos = d.lotes.filter((l) => (st.get(l.id) ?? 0) >= 20 && !(l.vencimiento && l.vencimiento < h));
  for (let dia = 120; dia >= 1; dia--) {
    const fecha = sumarDias(h, -dia);
    for (let k = 0; k < 2 + Math.floor(azar() * 3); k++) {
      const l = candidatos[Math.floor(azar() * candidatos.length)];
      if (!l) break;
      const disp = st.get(l.id) ?? 0;
      const cant = Math.max(1, Math.floor(disp * (0.005 + azar() * 0.02)));
      if (cant >= disp) continue;
      st.set(l.id, disp - cant);
      comp++;
      out.push({
        id: ++id, tipo: 'retiro', lote_id: l.id, cantidad: -cant, usuario_id: usuarios[Math.floor(azar() * usuarios.length)],
        destinatario_id: destinos[Math.floor(azar() * destinos.length)], comprobante: `R-${fecha.slice(0, 4)}-${String(comp).padStart(5, '0')}`,
        oc_id: null, proveedor: null, motivo: null, origen_id: null, creado_en: `${fecha}T${String(11 + Math.floor(azar() * 8)).padStart(2, '0')}:${String(Math.floor(azar() * 60)).padStart(2, '0')}:00-03:00`,
      });
    }
  }
  // El historial simulado es previo: se descuenta del saldo inicial para que el stock actual siga igual al Excel.
  return out.map((m) => ({ ...m, cantidad: m.cantidad }));
}

function inicial(): Estado {
  const base = semilla as unknown as Omit<Datos, 'perfiles' | 'parametros' | 'recepciones' | 'recepcionItems'>;
  const d: Datos = {
    ...base, perfiles: usuariosDemo(), parametros: { ...PARAMETROS_POR_DEFECTO }, recepciones: [], recepcionItems: [],
    ocItems: [...base.ocItems], ocs: [...base.ocs],
  };
  // El saldo inicial del Excel se fecha 121 días atrás; el historial simulado lo consume, y un ajuste final
  // devuelve cada lote al stock real del Excel para que el inventario coincida con la planilla.
  const inicio = sumarDias(hoy(), -121) + 'T09:00:00-03:00';
  d.movimientos = d.movimientos.map((m) => ({ ...m, creado_en: inicio }));
  const sim = historialSimulado(d);
  const usado = stockPorLote(sim);
  let id = d.movimientos.length + sim.length;
  const ajustes: Movimiento[] = [];
  for (const [lote, c] of usado) ajustes.push({
    id: ++id, tipo: 'ingreso', lote_id: lote, cantidad: -c, usuario_id: 'u1', destinatario_id: null, comprobante: null, oc_id: null,
    proveedor: 'Reposición simulada', motivo: 'Demostración: reposición para mantener el stock del Excel', origen_id: null, creado_en: sumarDias(hoy(), -60) + 'T10:00:00-03:00',
  });
  d.movimientos = [...d.movimientos, ...sim, ...ajustes];
  // Una OC de ejemplo pendiente, para probar la recepción conforme.
  const sinStock = d.insumos.slice(0, 3);
  if (sinStock.length) {
    d.ocs.unshift({ id: 'oc-demo', codigo_mp: '1666-999-AG26', n_orden_interna: null, proveedor: 'PROVEEDOR DE EJEMPLO SPA', tipo: 'Compra Ágil', fecha: sumarDias(hoy(), -5), estado: 'emitida', descripcion: 'OC de ejemplo para probar la recepción conforme', monto_total: 0, creada_por: 'u1', creado_en: new Date().toISOString() });
    sinStock.forEach((i, k) => d.ocItems.push({ id: 9000 + k, oc_id: 'oc-demo', insumo_id: i.id, cantidad: 10 * (k + 1), precio_unitario: Math.round(i.precio_unitario ?? 1000), cantidad_recibida: 0 }));
    d.ocs[0].monto_total = Math.round(d.ocItems.filter((x) => x.oc_id === 'oc-demo').reduce((s, x) => s + x.cantidad * x.precio_unitario, 0) * 1.19);
  }
  return { ...d, auditoria: [], seq: sim.length + 1 };
}

export function crearApiMock(): Api {
  let E: Estado;
  try { E = JSON.parse(localStorage.getItem(CLAVE) ?? '') as Estado; } catch { E = inicial(); }
  if (!E?.insumos) E = inicial();
  const guardar = () => localStorage.setItem(CLAVE, JSON.stringify(E));
  guardar();

  const yo = (): Perfil => {
    const id = sessionStorage.getItem(SESION);
    const p = E.perfiles.find((x) => x.id === id && x.activo && !x.eliminado);
    if (!p) throw new Error('Su sesión expiró. Vuelva a ingresar.');
    return p;
  };
  const exigir = (p: Permiso) => { const u = yo(); if (!u.permisos.includes(p)) throw new Error(`Su usuario no tiene el permiso «${p}».`); return u; };
  const auditar = (accion: string, detalle: string) =>
    E.auditoria.unshift({ id: E.auditoria.length + 1, usuario_id: sessionStorage.getItem(SESION), accion, detalle, creado_en: new Date().toISOString() });
  const stock = (loteId: string) => stockPorLote(E.movimientos.filter((m) => m.lote_id === loteId)).get(loteId) ?? 0;
  const nuevoMov = (m: Omit<Movimiento, 'id' | 'creado_en' | 'usuario_id'>) =>
    E.movimientos.push({ ...m, id: E.movimientos.length + 1, usuario_id: yo().id, creado_en: new Date().toISOString() });
  const claveTemporal = () => {
    const c = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    return Array.from(crypto.getRandomValues(new Uint32Array(10)), (n) => c[n % c.length]).join('');
  };
  const transaccion = async <T>(f: () => T): Promise<T> => {
    await espera();
    const copia = JSON.stringify(E);
    try { const r = f(); guardar(); return r; } catch (e) { E = JSON.parse(copia); throw e; }
  };

  return {
    modo: 'mock',
    async sesion() { try { return yo(); } catch { return null; } },
    async login(usuario, clave) {
      await espera();
      const p = E.perfiles.find((x) => x.usuario === usuario.trim().toLowerCase() && !x.eliminado);
      if (!p || clave.length < 4) throw new Error('Usuario o contraseña incorrectos.');
      if (!p.activo) throw new Error('Usuario desactivado. Consulte al Administrador.');
      sessionStorage.setItem(SESION, p.id);
      return p;
    },
    async logout() { sessionStorage.removeItem(SESION); },
    cambiarClave: (_actual, nueva) => transaccion(() => {
      if (nueva.length < 8) throw new Error('La contraseña no cumple los requisitos mínimos.');
      yo().debe_cambiar_clave = false;
      auditar('Cambio de contraseña', 'El usuario cambió su contraseña');
    }),
    async cargar() {
      await espera(); yo();
      const { auditoria: _a, seq: _s, ...d } = E;
      return structuredClone(d);
    },
    async auditoria() { exigir('admin'); return structuredClone(E.auditoria); },
    retiro: (items, destinatarioId, motivo) => transaccion(() => {
      exigir('retirar');
      if (!items.length) throw new Error('El retiro no tiene insumos.');
      if (!E.destinatarios.some((d) => d.id === destinatarioId && d.activo)) throw new Error('Seleccione un destinatario válido.');
      const comp = `R-${hoy().slice(0, 4)}-${String(E.seq++).padStart(5, '0')}`;
      for (const it of items) {
        const l = E.lotes.find((x) => x.id === it.lote_id);
        if (!l) throw new Error('El lote no existe.');
        const nombre = E.insumos.find((i) => i.id === l.insumo_id)!.nombre;
        if (!(it.cantidad > 0)) throw new Error('La cantidad debe ser mayor que cero.');
        if (l.vencimiento && l.vencimiento < hoy()) throw new Error(`${nombre} (lote vencido): no se puede retirar.`);
        const s = stock(l.id);
        if (it.cantidad > s) throw new Error(`${nombre}: solo quedan ${s} en el lote.`);
        nuevoMov({ tipo: 'retiro', lote_id: l.id, cantidad: -it.cantidad, destinatario_id: destinatarioId, comprobante: comp, oc_id: null, proveedor: null, motivo: motivo || null, origen_id: null });
      }
      return comp;
    }),
    devolucion: (retiroId, cantidad, motivo) => transaccion(() => {
      const u = exigir('retirar');
      const r = E.movimientos.find((m) => m.id === retiroId && m.tipo === 'retiro');
      if (!r) throw new Error('El retiro no existe.');
      if (r.usuario_id !== u.id && !u.permisos.includes('toma')) throw new Error('Solo quien retiró o el encargado de bodega puede registrar la devolución.');
      const dev = E.movimientos.filter((m) => m.origen_id === r.id && m.tipo === 'devolucion').reduce((s, m) => s + m.cantidad, 0);
      if (!(cantidad > 0) || cantidad > -r.cantidad - dev) throw new Error(`Puede devolver como máximo ${-r.cantidad - dev}.`);
      if (motivo.trim().length < 3) throw new Error('Indique el motivo de la devolución.');
      nuevoMov({ tipo: 'devolucion', lote_id: r.lote_id, cantidad, destinatario_id: r.destinatario_id, comprobante: r.comprobante, oc_id: null, proveedor: null, motivo: motivo.trim(), origen_id: r.id });
    }),
    ingreso: (d) => transaccion(() => {
      exigir('ingresar');
      if (!(d.cantidad > 0)) throw new Error('La cantidad debe ser mayor que cero.');
      const lote = d.lote.trim().toUpperCase();
      let l = E.lotes.find((x) => x.insumo_id === d.insumo_id && x.lote === lote);
      if (!l) {
        if (!d.vencimiento) throw new Error('El lote es nuevo: indique su vencimiento.');
        if (d.vencimiento <= hoy()) throw new Error('No se puede ingresar un lote vencido.');
        l = { id: crypto.randomUUID(), insumo_id: d.insumo_id, lote, vencimiento: d.vencimiento };
        E.lotes.push(l);
      } else if (d.vencimiento && l.vencimiento && d.vencimiento !== l.vencimiento) {
        throw new Error(`El lote ${lote} ya existe con otro vencimiento: revise la fecha.`);
      }
      const oc = d.oc_codigo ? E.ocs.find((o) => o.codigo_mp === d.oc_codigo!.trim().toUpperCase()) : undefined;
      nuevoMov({ tipo: 'ingreso', lote_id: l.id, cantidad: d.cantidad, destinatario_id: null, comprobante: null, oc_id: oc?.id ?? null, proveedor: d.proveedor || null, motivo: [d.motivo, !oc && d.oc_codigo ? 'OC ' + d.oc_codigo.toUpperCase() : ''].filter(Boolean).join(' · ') || null, origen_id: null });
    }),
    toma: (conteos, observacion) => transaccion(() => {
      exigir('toma');
      let n = 0;
      for (const c of conteos) {
        if (!(c.contado >= 0)) throw new Error('El conteo no puede ser negativo.');
        const s = stock(c.lote_id);
        if (c.contado !== s) { nuevoMov({ tipo: 'ajuste', lote_id: c.lote_id, cantidad: c.contado - s, destinatario_id: null, comprobante: null, oc_id: null, proveedor: null, motivo: observacion || 'Toma de inventario', origen_id: null }); n++; }
      }
      auditar('Toma de inventario', `${n} ajustes`);
      return n;
    }),
    baja: (loteId, cantidad, motivo) => transaccion(() => {
      exigir('toma');
      if (motivo.trim().length < 3) throw new Error('Indique el motivo de la baja.');
      const s = stock(loteId);
      if (!(cantidad > 0) || cantidad > s) throw new Error(`La baja debe estar entre 1 y ${s}.`);
      nuevoMov({ tipo: 'baja', lote_id: loteId, cantidad: -cantidad, destinatario_id: null, comprobante: null, oc_id: null, proveedor: null, motivo: motivo.trim(), origen_id: null });
    }),
    revertir: (movId, motivo) => transaccion(() => {
      exigir('admin');
      if (motivo.trim().length < 3) throw new Error('Indique el motivo de la reversión.');
      const r = E.movimientos.find((m) => m.id === movId);
      if (!r) throw new Error('El movimiento no existe.');
      if (r.tipo === 'reversion') throw new Error('Una reversión no se revierte: registre un movimiento nuevo.');
      if (E.movimientos.some((m) => m.origen_id === movId && m.tipo === 'reversion')) throw new Error('Este movimiento ya fue revertido.');
      if (stock(r.lote_id) - r.cantidad < 0) throw new Error('No se puede revertir: el lote quedaría con stock negativo.');
      nuevoMov({ tipo: 'reversion', lote_id: r.lote_id, cantidad: -r.cantidad, destinatario_id: r.destinatario_id, comprobante: r.comprobante, oc_id: null, proveedor: null, motivo: motivo.trim(), origen_id: r.id });
      auditar('Reversión', `Movimiento #${movId}: ${motivo.trim()}`);
    }),
    guardarInsumo: (p) => transaccion(() => {
      exigir('admin');
      const nombre = p.nombre.trim().toUpperCase();
      if (E.insumos.some((i) => i.nombre === nombre && i.id !== p.id)) throw new Error('Ya existe un insumo con ese nombre.');
      if (p.id) {
        const i = E.insumos.find((x) => x.id === p.id)!;
        Object.assign(i, { ...p, nombre });
        auditar('Insumo modificado', nombre);
        return i.id;
      }
      const id = crypto.randomUUID();
      E.insumos.push({ id, codigo: `INS-${String(E.insumos.length + 1).padStart(3, '0')}`, categoria_id: null, unidad: 'unid.', stock_minimo: 0, requiere_frio: false, precio_unitario: null, activo: true, ...p, nombre });
      auditar('Insumo creado', nombre);
      return id;
    }),
    guardarDestinatario: (d) => transaccion(() => {
      exigir('admin');
      if (E.destinatarios.some((x) => x.nombre.toLowerCase() === d.nombre.trim().toLowerCase() && x.id !== d.id)) throw new Error('Ya existe un destinatario con ese nombre.');
      if (d.id) { Object.assign(E.destinatarios.find((x) => x.id === d.id)!, { ...d, nombre: d.nombre.trim() }); auditar('Destinatario modificado', d.nombre); }
      else { E.destinatarios.push({ ...d, nombre: d.nombre.trim(), id: Math.max(0, ...E.destinatarios.map((x) => x.id)) + 1 }); auditar('Destinatario creado', d.nombre); }
    }),
    guardarParametros: (p) => transaccion(() => { exigir('admin'); E.parametros = { ...p }; auditar('Parámetros', JSON.stringify(p)); }),
    actualizarPerfil: (id, p) => transaccion(() => {
      exigir('admin');
      const u = E.perfiles.find((x) => x.id === id && !x.eliminado);
      if (!u) throw new Error('El usuario no existe.');
      Object.assign(u, p);
      if (!E.perfiles.some((x) => x.activo && !x.eliminado && x.permisos.includes('admin'))) throw new Error('Debe quedar al menos un Administrador activo.');
      auditar('Permisos', `${u.usuario}: ${p.permisos.join(', ')}${p.activo ? '' : ' (desactivado)'}`);
    }),
    crearUsuario: (d) => transaccion(() => {
      exigir('admin');
      if (!/^[a-z0-9._-]{3,30}$/.test(d.usuario)) throw new Error('El usuario debe tener entre 3 y 30 letras minúsculas o números, sin espacios.');
      if (E.perfiles.some((x) => x.usuario === d.usuario)) throw new Error('Ese nombre de usuario ya existe.');
      E.perfiles.push({ ...d, id: crypto.randomUUID(), activo: true, eliminado: false, debe_cambiar_clave: true });
      auditar('Usuario creado', `${d.usuario} · ${d.nombre}`);
      return claveTemporal();
    }),
    restablecerClave: (id) => transaccion(() => {
      exigir('admin');
      const u = E.perfiles.find((x) => x.id === id)!;
      u.debe_cambiar_clave = true;
      auditar('Contraseña restablecida', u.usuario);
      return claveTemporal();
    }),
    eliminarUsuario: (id) => transaccion(() => {
      const yoMismo = exigir('admin');
      if (yoMismo.id === id) throw new Error('No puede eliminar su propio usuario.');
      const u = E.perfiles.find((x) => x.id === id)!;
      u.eliminado = true; u.activo = false;
      if (!E.perfiles.some((x) => x.activo && !x.eliminado && x.permisos.includes('admin'))) throw new Error('Debe quedar al menos un Administrador activo.');
      auditar('Usuario eliminado', `${u.usuario} · ${u.nombre}`);
    }),
    crearOC: (d) => transaccion(() => {
      exigir('compras');
      const codigo = d.codigo.trim().toUpperCase();
      if (!RE_OC.test(codigo)) throw new Error('El N° de OC no tiene el formato de Mercado Público (ej.: 1666-717-TD26).');
      if (E.ocs.some((o) => o.codigo_mp === codigo && o.estado !== 'historica')) throw new Error(`La OC ${codigo} ya está registrada.`);
      if (d.proveedor.trim().length < 3) throw new Error('Ingrese el proveedor.');
      if (!d.items.length) throw new Error('Agregue al menos un insumo.');
      const id = crypto.randomUUID();
      const neto = d.items.reduce((s, x) => s + x.cantidad * x.precio_unitario, 0);
      E.ocs.unshift({ id, codigo_mp: codigo, n_orden_interna: null, proveedor: d.proveedor.trim(), tipo: d.tipo, fecha: d.fecha, estado: 'emitida', descripcion: d.descripcion || null, monto_total: Math.round(neto * 1.19), creada_por: yo().id, creado_en: new Date().toISOString() });
      let n = Math.max(0, ...E.ocItems.map((x) => x.id));
      for (const it of d.items) E.ocItems.push({ id: ++n, oc_id: id, ...it, cantidad_recibida: 0 });
      auditar('Orden de compra', `OC ${codigo} · ${d.proveedor}`);
      return id;
    }),
    recepcion: (ocId, items, observacion) => transaccion(() => {
      const u = exigir('recepcion');
      const oc = E.ocs.find((o) => o.id === ocId);
      if (!oc || !['emitida', 'parcial'].includes(oc.estado)) throw new Error('La OC no está pendiente de recepción.');
      if (!items.length) throw new Error('Indique al menos una cantidad recibida.');
      const rid = crypto.randomUUID();
      E.recepciones.push({ id: rid, oc_id: ocId, usuario_id: u.id, observacion: observacion || null, creado_en: new Date().toISOString() });
      for (const it of items) {
        const oi = E.ocItems.find((x) => x.id === it.oc_item_id && x.oc_id === ocId);
        if (!oi) throw new Error('Línea de OC inválida.');
        const ins = E.insumos.find((i) => i.id === oi.insumo_id)!;
        if (!(it.cantidad > 0) || it.cantidad > oi.cantidad - oi.cantidad_recibida) throw new Error(`${ins.nombre}: la cantidad recibida debe estar entre 1 y ${oi.cantidad - oi.cantidad_recibida}.`);
        if (!(it.precio_unitario > 0)) throw new Error(`${ins.nombre}: ingrese el precio unitario.`);
        const lote = it.lote.trim().toUpperCase();
        let l = E.lotes.find((x) => x.insumo_id === ins.id && x.lote === lote);
        if (!l) {
          if (!it.vencimiento) throw new Error(`${ins.nombre}: el lote es nuevo, indique su vencimiento.`);
          if (it.vencimiento <= hoy()) throw new Error(`${ins.nombre}: no se puede recibir un lote vencido.`);
          l = { id: crypto.randomUUID(), insumo_id: ins.id, lote, vencimiento: it.vencimiento };
          E.lotes.push(l);
        }
        nuevoMov({ tipo: 'ingreso', lote_id: l.id, cantidad: it.cantidad, destinatario_id: null, comprobante: null, oc_id: ocId, proveedor: oc.proveedor, motivo: `Recepción conforme OC ${oc.codigo_mp}`, origen_id: null });
        E.recepcionItems.push({ id: E.recepcionItems.length + 1, recepcion_id: rid, insumo_id: ins.id, lote_id: l.id, cantidad: it.cantidad, precio_unitario: it.precio_unitario });
        oi.cantidad_recibida += it.cantidad; oi.precio_unitario = it.precio_unitario;
        if (ins.precio_unitario !== it.precio_unitario) { auditar('Precio actualizado', `${ins.nombre}: ${ins.precio_unitario ?? 'sin precio'} → ${it.precio_unitario} (OC ${oc.codigo_mp})`); ins.precio_unitario = it.precio_unitario; }
      }
      oc.estado = E.ocItems.filter((x) => x.oc_id === ocId).every((x) => x.cantidad_recibida >= x.cantidad) ? 'recepcionada' : 'parcial';
      auditar('Recepción conforme', `OC ${oc.codigo_mp}`);
    }),
  };
}
