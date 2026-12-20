// Cálculo de informes y estadísticas a partir de los movimientos (independiente de la pantalla).
import type { Movimiento } from '../api/tipos';
import { TIPOS_DESTINATARIO, TIPOS_MOVIMIENTO } from '../api/tipos';
import type { Inventario } from './contexto';
import type { Informe } from './exportar';
import { diaDe, diasEntre, fFecha, fFechaHora, fMes, fNum, fPeso, mesDe } from './formato';
import { esConsumo, estadoVencimiento, redondear, sugerenciasCompra } from './stock';

export type TipoInforme = 'dest' | 'insumo' | 'usuario' | 'mes' | 'valor' | 'venc' | 'critico' | 'hist';
export const INFORMES: [TipoInforme, string][] = [
  ['dest', 'Por destinatario'], ['insumo', 'Consumo por insumo'], ['usuario', 'Por usuario'], ['mes', 'Por mes'],
  ['valor', 'Inventario valorizado'], ['venc', 'Vencimientos'], ['critico', 'Stock crítico'], ['hist', 'Historial'],
];

export interface Filtros { desde: string; hasta: string; destino: string } // destino: '' | 'servicio' | 'establecimiento' | id

const enPeriodo = (m: Movimiento, f: Filtros) => { const d = diaDe(m.creado_en); return d >= f.desde && d <= f.hasta; };
const precio = (inv: Inventario, m: Movimiento) => inv.insumo(inv.lote(m.lote_id)!.insumo_id)!.precio_unitario ?? 0;

/** Consumo del período, filtrado por destinatario o tipo de destinatario. */
export function consumoPeriodo(inv: Inventario, f: Filtros) {
  return inv.movimientos.filter((m) => {
    if (!esConsumo(m) || !enPeriodo(m, f)) return false;
    if (!f.destino) return true;
    const d = inv.destino(m.destinatario_id);
    return f.destino === d?.tipo || f.destino === String(m.destinatario_id);
  });
}

function agrupar<K extends string | number>(movs: Movimiento[], clave: (m: Movimiento) => K | null, inv: Inventario) {
  const g = new Map<K, { cant: number; valor: number; entregas: Set<string>; insumos: Set<string> }>();
  for (const m of movs) {
    const k = clave(m);
    if (k === null) continue;
    const x = g.get(k) ?? { cant: 0, valor: 0, entregas: new Set<string>(), insumos: new Set<string>() };
    x.cant = redondear(x.cant - m.cantidad);
    x.valor -= m.cantidad * precio(inv, m);
    if (m.tipo === 'retiro') x.entregas.add(m.comprobante ?? String(m.id));
    x.insumos.add(inv.lote(m.lote_id)!.insumo_id);
    g.set(k, x);
  }
  return g;
}

const periodo = (f: Filtros) => `Período ${fFecha(f.desde)} al ${fFecha(f.hasta)}`;

export function calcularInforme(tipo: TipoInforme, inv: Inventario, f: Filtros): Informe & { ids?: (string | number)[]; movs?: Movimiento[] } {
  const mv = consumoPeriodo(inv, f);
  const nombreDestino = f.destino === 'servicio' || f.destino === 'establecimiento' ? TIPOS_DESTINATARIO[f.destino] + 's' : f.destino ? inv.destino(Number(f.destino))?.nombre : '';
  const sub = periodo(f) + (nombreDestino ? ` · ${nombreDestino}` : '');
  switch (tipo) {
    case 'dest': {
      if (f.destino && !['servicio', 'establecimiento'].includes(f.destino)) {
        const g = [...agrupar(mv, (m) => inv.lote(m.lote_id)!.insumo_id, inv)].sort((a, b) => b[1].valor - a[1].valor || b[1].cant - a[1].cant);
        return {
          titulo: `Material entregado a ${nombreDestino}`, subtitulo: periodo(f),
          columnas: ['Insumo', 'Cantidad', 'Unidad', 'N° entregas', 'Valor neto'],
          filas: g.map(([id, x]) => { const i = inv.insumo(id)!; return [i.nombre, x.cant, i.unidad, x.entregas.size, i.precio_unitario ? fPeso(x.valor) : 'sin precio']; }),
          total: ['Total', null, null, new Set(mv.filter((m) => m.tipo === 'retiro').map((m) => m.comprobante)).size, fPeso(g.reduce((s, [, x]) => s + x.valor, 0))],
        };
      }
      const g = [...agrupar(mv, (m) => m.destinatario_id, inv)].sort((a, b) => b[1].valor - a[1].valor);
      return {
        titulo: 'Material entregado por destinatario', subtitulo: sub, ids: g.map(([id]) => id),
        columnas: ['Destinatario', 'Tipo', 'N° entregas', 'Insumos distintos', 'Unidades', 'Valor neto'],
        filas: g.map(([id, x]) => { const d = inv.destino(id)!; return [d.nombre, TIPOS_DESTINATARIO[d.tipo], x.entregas.size, x.insumos.size, x.cant, fPeso(x.valor)]; }),
        total: ['Total', null, g.reduce((s, [, x]) => s + x.entregas.size, 0), null, redondear(g.reduce((s, [, x]) => s + x.cant, 0)), fPeso(g.reduce((s, [, x]) => s + x.valor, 0))],
      };
    }
    case 'insumo': {
      const dias = Math.max(1, diasEntre(f.desde, f.hasta) + 1);
      const g = [...agrupar(mv, (m) => inv.lote(m.lote_id)!.insumo_id, inv)].sort((a, b) => b[1].cant - a[1].cant);
      return {
        titulo: 'Consumo por insumo', subtitulo: sub,
        columnas: ['Insumo', 'Categoría', 'Consumo', 'Unidad', 'Promedio mensual', 'Stock actual', 'Valor neto'],
        filas: g.map(([id, x]) => { const i = inv.insumo(id)!; return [i.nombre, inv.categoria(i.categoria_id), x.cant, i.unidad, redondear((x.cant / dias) * 30), inv.sIns.get(id) ?? 0, i.precio_unitario ? fPeso(x.valor) : 'sin precio']; }),
        total: ['Total', null, null, null, null, null, fPeso(g.reduce((s, [, x]) => s + x.valor, 0))],
      };
    }
    case 'usuario': {
      const g = [...agrupar(mv, (m) => m.usuario_id, inv)].sort((a, b) => b[1].entregas.size - a[1].entregas.size);
      return {
        titulo: 'Retiros por usuario', subtitulo: sub, columnas: ['Usuario', 'Cargo', 'N° retiros', 'Unidades', 'Valor neto'],
        filas: g.map(([id, x]) => { const p = inv.perfilDe(id); return [p?.nombre ?? '—', p?.cargo ?? '', x.entregas.size, x.cant, fPeso(x.valor)]; }),
      };
    }
    case 'mes': {
      const g = [...agrupar(mv, (m) => mesDe(m.creado_en), inv)].sort((a, b) => a[0].localeCompare(b[0]));
      return {
        titulo: 'Consumo por mes', subtitulo: sub, columnas: ['Mes', 'N° retiros', 'Insumos distintos', 'Unidades', 'Valor neto'],
        filas: g.map(([m, x]) => [fMes(m), x.entregas.size, x.insumos.size, x.cant, fPeso(x.valor)]),
        total: ['Total', g.reduce((s, [, x]) => s + x.entregas.size, 0), null, redondear(g.reduce((s, [, x]) => s + x.cant, 0)), fPeso(g.reduce((s, [, x]) => s + x.valor, 0))],
      };
    }
    case 'valor': {
      const filas = inv.insumos.filter((i) => i.activo && (inv.sIns.get(i.id) ?? 0) > 0).sort((a, b) => ((inv.sIns.get(b.id) ?? 0) * (b.precio_unitario ?? 0)) - ((inv.sIns.get(a.id) ?? 0) * (a.precio_unitario ?? 0)));
      const total = filas.reduce((s, i) => s + (inv.sIns.get(i.id) ?? 0) * (i.precio_unitario ?? 0), 0);
      return {
        titulo: 'Inventario valorizado', subtitulo: `Al ${fFecha(inv.hoy)} · precios netos (sin IVA); ${filas.filter((i) => !i.precio_unitario).length} insumos sin precio no suman`,
        columnas: ['Insumo', 'Categoría', 'Stock', 'Unidad', 'Precio unit. neto', 'Valor neto'],
        filas: filas.map((i) => { const s = inv.sIns.get(i.id) ?? 0; return [i.nombre, inv.categoria(i.categoria_id), s, i.unidad, i.precio_unitario ? fPeso(i.precio_unitario) : 'sin precio', i.precio_unitario ? fPeso(s * i.precio_unitario) : '—']; }),
        total: ['Total', null, null, null, null, fPeso(total)],
      };
    }
    case 'venc': {
      const lotes = inv.lotes.filter((l) => (inv.sLote.get(l.id) ?? 0) > 0 && ['vencido', 'por_vencer'].includes(estadoVencimiento(l.vencimiento, inv.hoy, inv.parametros.dias_por_vencer)))
        .sort((a, b) => (a.vencimiento ?? '').localeCompare(b.vencimiento ?? ''));
      return {
        titulo: 'Lotes vencidos y por vencer', subtitulo: `Al ${fFecha(inv.hoy)} · por vencer = dentro de ${inv.parametros.dias_por_vencer} días`,
        columnas: ['Insumo', 'Lote', 'Vencimiento', 'Días', 'Estado', 'Stock', 'Valor neto'],
        filas: lotes.map((l) => { const i = inv.insumo(l.insumo_id)!, s = inv.sLote.get(l.id) ?? 0, d = diasEntre(inv.hoy, l.vencimiento!); return [i.nombre, l.lote, fFecha(l.vencimiento), d, d < 0 ? 'Vencido' : 'Por vencer', s, i.precio_unitario ? fPeso(s * i.precio_unitario) : '—']; }),
      };
    }
    case 'critico': {
      const sg = sugerenciasCompra(inv, inv.hoy);
      const m = { sin_stock: 'Sin stock', bajo_minimo: 'Bajo el mínimo', cobertura: 'Cobertura insuficiente' };
      return {
        titulo: 'Stock crítico y sugerencia de compra', subtitulo: `Al ${fFecha(inv.hoy)} · cobertura objetivo ${inv.parametros.meses_cobertura} meses`,
        columnas: ['Insumo', 'Situación', 'Stock vigente', 'Mínimo', 'Consumo/mes', 'Cobertura (días)', 'En OC pendiente', 'Sugerido', 'Unidad'],
        filas: sg.map((x) => [x.insumo.nombre, m[x.motivo], x.stock, x.insumo.stock_minimo, x.consumoMensual, x.coberturaDias, x.pendienteOC, x.sugerido, x.insumo.unidad]),
      };
    }
    case 'hist': {
      const movs = inv.movimientos.filter((m) => enPeriodo(m, f) && (!f.destino || f.destino === inv.destino(m.destinatario_id)?.tipo || f.destino === String(m.destinatario_id))).slice().reverse();
      return {
        titulo: 'Historial de movimientos', subtitulo: sub, movs,
        columnas: ['Fecha', 'Tipo', 'Insumo', 'Lote', 'Cantidad', 'Destinatario', 'Comprobante / OC', 'Usuario', 'Detalle'],
        filas: movs.map((m) => { const l = inv.lote(m.lote_id)!; return [fFechaHora(m.creado_en), TIPOS_MOVIMIENTO[m.tipo], inv.insumo(l.insumo_id)!.nombre, l.lote, m.cantidad, inv.destino(m.destinatario_id)?.nombre ?? '', m.comprobante ?? (m.oc_id ? inv.ocs.find((o) => o.id === m.oc_id)?.codigo_mp ?? '' : ''), inv.perfilDe(m.usuario_id)?.nombre ?? '', [m.proveedor, m.motivo].filter(Boolean).join(' · ')]; }),
      };
    }
  }
}

export const celda = (c: string | number | null) => (typeof c === 'number' ? fNum(c) : c ?? '');
