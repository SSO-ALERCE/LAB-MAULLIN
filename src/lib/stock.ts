// Lógica de inventario pura (sin red ni pantalla), probada con Vitest.
// Regla de oro: el stock es SIEMPRE la suma de los movimientos.

import type { Datos, Insumo, Lote, Movimiento, OcItem, OrdenCompra } from '../api/tipos';
import { diaDe, diasEntre, sumarDias } from './formato';

export type EstadoVenc = 'vencido' | 'por_vencer' | 'ok' | 'sin_fecha';

/** Stock por lote = suma de las cantidades (con signo) de sus movimientos. */
export function stockPorLote(movs: Pick<Movimiento, 'lote_id' | 'cantidad'>[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const x of movs) m.set(x.lote_id, redondear((m.get(x.lote_id) ?? 0) + Number(x.cantidad)));
  return m;
}

/** Stock por insumo = suma del stock de sus lotes. */
export function stockPorInsumo(lotes: Lote[], sLote: Map<string, number>): Map<string, number> {
  const m = new Map<string, number>();
  for (const l of lotes) m.set(l.insumo_id, redondear((m.get(l.insumo_id) ?? 0) + (sLote.get(l.id) ?? 0)));
  return m;
}

export const redondear = (n: number) => Math.round(n * 100) / 100;

export function estadoVencimiento(venc: string | null, hoy: string, diasPorVencer: number): EstadoVenc {
  if (!venc) return 'sin_fecha';
  if (venc < hoy) return 'vencido';
  if (venc <= sumarDias(hoy, diasPorVencer)) return 'por_vencer';
  return 'ok';
}

/** Orden FEFO: primero el que vence antes; sin fecha al final; a igual fecha, por N° de lote. */
export function ordenFefo(a: Lote, b: Lote): number {
  if (a.vencimiento !== b.vencimiento) {
    if (!a.vencimiento) return 1;
    if (!b.vencimiento) return -1;
    return a.vencimiento < b.vencimiento ? -1 : 1;
  }
  return a.lote.localeCompare(b.lote);
}

/** Lotes de un insumo que se pueden retirar hoy (con stock y no vencidos), en orden FEFO. */
export function lotesDisponibles(lotes: Lote[], sLote: Map<string, number>, insumoId: string, hoy: string): Lote[] {
  return lotes
    .filter((l) => l.insumo_id === insumoId && (sLote.get(l.id) ?? 0) > 0 && !(l.vencimiento && l.vencimiento < hoy))
    .sort(ordenFefo);
}

export class StockInsuficiente extends Error {
  constructor(public disponible: number) {
    super(`Stock insuficiente: solo hay ${disponible} disponibles (sin contar lotes vencidos).`);
  }
}

/**
 * Reparte una cantidad entre los lotes de un insumo según FEFO.
 * Nunca toma lotes vencidos y nunca deja un lote en negativo.
 */
export function asignarFefo(lotes: Lote[], sLote: Map<string, number>, insumoId: string, cantidad: number, hoy: string) {
  if (!(cantidad > 0)) throw new Error('La cantidad debe ser mayor que cero.');
  const disp = lotesDisponibles(lotes, sLote, insumoId, hoy);
  const total = redondear(disp.reduce((s, l) => s + (sLote.get(l.id) ?? 0), 0));
  if (cantidad > total) throw new StockInsuficiente(total);
  const out: { lote: Lote; cantidad: number }[] = [];
  let falta = cantidad;
  for (const l of disp) {
    if (falta <= 0) break;
    const toma = Math.min(falta, sLote.get(l.id) ?? 0);
    out.push({ lote: l, cantidad: redondear(toma) });
    falta = redondear(falta - toma);
  }
  return out;
}

/** Movimientos que cuentan como consumo (material entregado a un destinatario, neto de devoluciones y reversiones). */
export const esConsumo = (m: Movimiento) => m.destinatario_id !== null && (m.tipo === 'retiro' || m.tipo === 'devolucion' || m.tipo === 'reversion');

/** Consumo neto (positivo) por insumo en un rango de fechas [desde, hasta]. */
export function consumoPorInsumo(movs: Movimiento[], loteIns: Map<string, string>, desde: string, hasta: string): Map<string, number> {
  const m = new Map<string, number>();
  for (const x of movs) {
    if (!esConsumo(x)) continue;
    const d = diaDe(x.creado_en);
    if (d < desde || d > hasta) continue;
    const ins = loteIns.get(x.lote_id);
    if (ins) m.set(ins, redondear((m.get(ins) ?? 0) - Number(x.cantidad)));
  }
  return m;
}

export interface Sugerencia {
  insumo: Insumo;
  stock: number;          // stock vigente (sin lotes vencidos)
  consumoMensual: number; // promedio de los últimos 90 días
  pendienteOC: number;    // pedido en OC emitidas o parciales, aún no recibido
  coberturaDias: number | null;
  sugerido: number;
  motivo: 'sin_stock' | 'bajo_minimo' | 'cobertura';
}

/** Cantidad pendiente de recibir por insumo en OC emitidas o con recepción parcial. */
export function pendientePorInsumo(ocs: OrdenCompra[], items: OcItem[]): Map<string, number> {
  const abiertas = new Set(ocs.filter((o) => o.estado === 'emitida' || o.estado === 'parcial').map((o) => o.id));
  const m = new Map<string, number>();
  for (const it of items) if (abiertas.has(it.oc_id)) m.set(it.insumo_id, (m.get(it.insumo_id) ?? 0) + it.cantidad - it.cantidad_recibida);
  return m;
}

/**
 * Sugerencia de compra: insumos sin stock, bajo el mínimo o que no alcanzan para los meses de cobertura.
 * Sugerido = máx(consumo mensual × meses, stock mínimo) − stock vigente − pendiente en OC.
 */
export function sugerenciasCompra(d: Datos, hoy: string): Sugerencia[] {
  const sLote = stockPorLote(d.movimientos);
  const vigente = new Map<string, number>();
  for (const l of d.lotes) {
    if (l.vencimiento && l.vencimiento < hoy) continue;
    vigente.set(l.insumo_id, (vigente.get(l.insumo_id) ?? 0) + (sLote.get(l.id) ?? 0));
  }
  const loteIns = new Map(d.lotes.map((l) => [l.id, l.insumo_id]));
  const consumo90 = consumoPorInsumo(d.movimientos, loteIns, sumarDias(hoy, -90), hoy);
  const pend = pendientePorInsumo(d.ocs, d.ocItems);
  const meses = d.parametros.meses_cobertura;
  const conLotes = new Set(d.lotes.map((l) => l.insumo_id));
  const out: Sugerencia[] = [];
  for (const i of d.insumos) {
    if (!i.activo) continue;
    const st = redondear(vigente.get(i.id) ?? 0);
    const p = redondear((consumo90.get(i.id) ?? 0) / 3);
    const pendienteOC = pend.get(i.id) ?? 0;
    const objetivo = Math.max(Math.ceil(p * meses), i.stock_minimo);
    let sugerido = Math.ceil(objetivo - st - pendienteOC);
    let motivo: Sugerencia['motivo'] | null = null;
    if (st <= 0) motivo = 'sin_stock';
    else if (st < i.stock_minimo) motivo = 'bajo_minimo';
    else if (sugerido > 0) motivo = 'cobertura';
    if (!motivo) continue;
    // Un insumo del catálogo que nunca ha tenido existencias ni tiene mínimo no se sugiere (ej. precios sin stock del Excel).
    if (motivo === 'sin_stock' && !conLotes.has(i.id) && i.stock_minimo === 0) continue;
    if (motivo === 'sin_stock' && sugerido <= 0 && pendienteOC === 0) sugerido = 1;
    if (sugerido <= 0) continue; // ya está cubierto por OC pendientes
    out.push({ insumo: i, stock: st, consumoMensual: p, pendienteOC, coberturaDias: p > 0 ? Math.round(st / (p / 30)) : null, sugerido, motivo });
  }
  const peso = { sin_stock: 0, bajo_minimo: 1, cobertura: 2 };
  return out.sort((a, b) => peso[a.motivo] - peso[b.motivo] || (a.coberturaDias ?? 0) - (b.coberturaDias ?? 0) || a.insumo.nombre.localeCompare(b.insumo.nombre));
}

/** Semáforo del insumo para listas: rojo (sin stock o vencido), ámbar (por vencer o bajo mínimo), verde. */
export function semaforo(i: Insumo, lotes: Lote[], sLote: Map<string, number>, hoy: string, diasPorVencer: number) {
  const conStock = lotes.filter((l) => l.insumo_id === i.id && (sLote.get(l.id) ?? 0) > 0);
  const st = conStock.reduce((s, l) => s + (sLote.get(l.id) ?? 0), 0);
  const estados = conStock.map((l) => estadoVencimiento(l.vencimiento, hoy, diasPorVencer));
  const proximo = conStock.map((l) => l.vencimiento).filter(Boolean).sort()[0] ?? null;
  let color: 'rojo' | 'ambar' | 'verde' = 'verde';
  let texto = 'Al día';
  if (st <= 0) { color = 'rojo'; texto = 'Sin stock'; }
  else if (estados.includes('vencido')) { color = 'rojo'; texto = 'Tiene lotes vencidos'; }
  else if (st < i.stock_minimo) { color = 'ambar'; texto = 'Bajo el mínimo'; }
  else if (estados.includes('por_vencer')) { color = 'ambar'; texto = `Vence en ${diasEntre(hoy, proximo!)} días`; }
  return { stock: redondear(st), color, texto, proximo };
}
