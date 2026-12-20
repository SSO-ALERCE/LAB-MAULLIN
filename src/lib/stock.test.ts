import { describe, expect, it } from 'vitest';
import type { Datos, Insumo, Lote, Movimiento } from '../api/tipos';
import { PARAMETROS_POR_DEFECTO } from '../api/tipos';
import {
  asignarFefo, consumoPorInsumo, estadoVencimiento, lotesDisponibles, semaforo, StockInsuficiente,
  stockPorInsumo, stockPorLote, sugerenciasCompra,
} from './stock';
import { fFecha, fFechaHora, hoy as hoySantiago, sumarDias } from './formato';

const HOY = '2026-12-19';
let n = 0;
const mov = (p: Partial<Movimiento> & Pick<Movimiento, 'lote_id' | 'cantidad'>): Movimiento => ({
  id: ++n, tipo: 'ingreso', usuario_id: null, destinatario_id: null, comprobante: null, oc_id: null, proveedor: null,
  motivo: null, origen_id: null, creado_en: '2026-12-01T12:00:00Z', ...p,
});
const ins = (id: string, p: Partial<Insumo> = {}): Insumo => ({
  id, codigo: id, nombre: id, categoria_id: null, unidad: 'unid.', stock_minimo: 0, requiere_frio: false, precio_unitario: null, activo: true, ...p,
});
const lotes: Lote[] = [
  { id: 'A1', insumo_id: 'A', lote: 'L-TARDE', vencimiento: '2028-01-01' },
  { id: 'A2', insumo_id: 'A', lote: 'L-PRONTO', vencimiento: '2027-01-15' },
  { id: 'A3', insumo_id: 'A', lote: 'L-VENCIDO', vencimiento: '2026-11-30' },
  { id: 'A4', insumo_id: 'A', lote: 'L-SINFECHA', vencimiento: null },
];
const movs = [
  mov({ lote_id: 'A1', cantidad: 100 }), mov({ lote_id: 'A2', cantidad: 30 }), mov({ lote_id: 'A3', cantidad: 50 }),
  mov({ lote_id: 'A4', cantidad: 10 }), mov({ lote_id: 'A2', cantidad: -10, tipo: 'retiro', destinatario_id: 1 }),
];

describe('stock = suma de movimientos', () => {
  it('suma con signo por lote y por insumo', () => {
    const s = stockPorLote(movs);
    expect(s.get('A1')).toBe(100);
    expect(s.get('A2')).toBe(20);
    expect(stockPorInsumo(lotes, s).get('A')).toBe(180);
  });
  it('una reversión deja el stock como estaba', () => {
    const extra = [...movs, mov({ lote_id: 'A1', cantidad: -5, tipo: 'retiro', destinatario_id: 1 }), mov({ lote_id: 'A1', cantidad: 5, tipo: 'reversion', destinatario_id: 1 })];
    expect(stockPorLote(extra).get('A1')).toBe(100);
  });
  it('evita errores de punto flotante', () => {
    expect(stockPorLote([mov({ lote_id: 'X', cantidad: 0.1 }), mov({ lote_id: 'X', cantidad: 0.2 })]).get('X')).toBe(0.3);
  });
});

describe('FEFO', () => {
  const s = stockPorLote(movs);
  it('ordena por vencimiento, sin vencidos y sin fecha al final', () => {
    expect(lotesDisponibles(lotes, s, 'A', HOY).map((l) => l.lote)).toEqual(['L-PRONTO', 'L-TARDE', 'L-SINFECHA']);
  });
  it('toma primero el lote que vence antes y reparte el resto', () => {
    const r = asignarFefo(lotes, s, 'A', 25, HOY);
    expect(r.map((x) => [x.lote.lote, x.cantidad])).toEqual([['L-PRONTO', 20], ['L-TARDE', 5]]);
  });
  it('nunca usa un lote vencido aunque tenga stock', () => {
    const r = asignarFefo(lotes, s, 'A', 130, HOY);
    expect(r.some((x) => x.lote.lote === 'L-VENCIDO')).toBe(false);
    expect(r.reduce((t, x) => t + x.cantidad, 0)).toBe(130);
  });
  it('rechaza retirar más de lo disponible (impide stock negativo)', () => {
    expect(() => asignarFefo(lotes, s, 'A', 131, HOY)).toThrow(StockInsuficiente);
    expect(() => asignarFefo(lotes, s, 'A', 0, HOY)).toThrow();
  });
});

describe('vencimientos y semáforo', () => {
  it('clasifica vencido, por vencer y al día', () => {
    expect(estadoVencimiento('2026-12-18', HOY, 60)).toBe('vencido');
    expect(estadoVencimiento('2026-12-19', HOY, 60)).toBe('por_vencer');
    expect(estadoVencimiento('2027-02-17', HOY, 60)).toBe('por_vencer');
    expect(estadoVencimiento('2027-02-18', HOY, 60)).toBe('ok');
    expect(estadoVencimiento(null, HOY, 60)).toBe('sin_fecha');
  });
  it('rojo si hay lotes vencidos con stock; rojo si no hay stock', () => {
    const s = stockPorLote(movs);
    expect(semaforo(ins('A'), lotes, s, HOY, 60).color).toBe('rojo');
    expect(semaforo(ins('B'), lotes, s, HOY, 60).texto).toBe('Sin stock');
  });
});

describe('consumo y sugerencias de compra', () => {
  const loteIns = new Map(lotes.map((l) => [l.id, l.insumo_id]));
  it('el consumo descuenta devoluciones', () => {
    const m = [...movs, mov({ lote_id: 'A2', cantidad: 4, tipo: 'devolucion', destinatario_id: 1 })];
    expect(consumoPorInsumo(m, loteIns, '2026-11-01', HOY).get('A')).toBe(6);
  });
  it('sugiere comprar lo sin stock y lo bajo el mínimo, descontando lo pedido en OC', () => {
    const d: Datos = {
      perfiles: [], categorias: [], destinatarios: [], recepciones: [], recepcionItems: [], parametros: PARAMETROS_POR_DEFECTO,
      insumos: [ins('A', { stock_minimo: 500 }), ins('B'), ins('C', { stock_minimo: 10 }), ins('D', { stock_minimo: 5 })],
      lotes: [...lotes, { id: 'C1', insumo_id: 'C', lote: 'C', vencimiento: '2030-01-01' }],
      movimientos: [...movs, mov({ lote_id: 'C1', cantidad: 50 })],
      ocs: [{ id: 'OC', codigo_mp: '1666-1-AG26', n_orden_interna: null, proveedor: 'X', tipo: null, fecha: HOY, estado: 'emitida', descripcion: null, monto_total: 0, creada_por: null, creado_en: HOY }],
      ocItems: [{ id: 1, oc_id: 'OC', insumo_id: 'A', cantidad: 100, precio_unitario: 1, cantidad_recibida: 0 }],
    };
    const sg = sugerenciasCompra(d, HOY);
    const a = sg.find((x) => x.insumo.id === 'A')!;
    expect(a.motivo).toBe('bajo_minimo');
    expect(a.stock).toBe(130); // el lote vencido no cuenta
    expect(a.sugerido).toBe(500 - 130 - 100);
    expect(sg.find((x) => x.insumo.id === 'D')?.motivo).toBe('sin_stock');
    expect(sg.find((x) => x.insumo.id === 'B')).toBeUndefined(); // nunca tuvo existencias ni mínimo
    expect(sg.find((x) => x.insumo.id === 'C')).toBeUndefined();
  });
});

describe('formato chileno y zona horaria', () => {
  it('usa la fecha de Santiago, no la de UTC', () => {
    // 02:30 UTC del 20-12 todavía es 19-12 en Santiago (UTC−3 en verano)
    expect(hoySantiago(new Date('2026-12-20T02:30:00Z'))).toBe('2026-12-19');
    expect(fFechaHora('2026-12-20T02:30:00Z')).toBe('19-12-2026 23:30');
  });
  it('formatea fechas dd-mm-aaaa y suma días', () => {
    expect(fFecha('2027-02-05')).toBe('05-02-2027');
    expect(sumarDias('2026-12-31', 1)).toBe('2027-01-01');
  });
});
