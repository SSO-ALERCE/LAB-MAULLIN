import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FileSpreadsheet, Plus, ShoppingCart, Trash2 } from 'lucide-react';
import type { EstadoOC } from '../api/tipos';
import { ESTADOS_OC, RE_OC, TIPOS_OC } from '../api/tipos';
import { Aviso, Boton, Campo, Cargando, Entrada, ErrorCaja, Insignia, Num, Pestanas, Selector, Tabla, Tarjeta, type Tono, Vacio } from '../components/ui';
import { api, type Inventario, useInventario, useOperacion, useSesion } from '../lib/contexto';
import { exportarExcel } from '../lib/exportar';
import { fFecha, fNum, fPeso } from '../lib/formato';
import { type Sugerencia, sugerenciasCompra } from '../lib/stock';

export const TONO_OC: Record<EstadoOC, Tono> = { emitida: 'ambar', parcial: 'ambar', recepcionada: 'verde', historica: 'gris' };
type Linea = { insumo_id: string; cantidad: string; precio: string };
type Borrador = { codigo: string; proveedor: string; tipo: string; fecha: string; descripcion: string; items: Linea[] };

export default function Compras() {
  const { puede } = useSesion();
  const { inv, isLoading, error, refetch } = useInventario();
  const pestanas: ['sugerencias' | 'nueva' | 'ordenes', string][] = [
    ...(puede('compras') ? [['sugerencias', 'Sugerencias de compra'], ['nueva', 'Nueva orden de compra']] as ['sugerencias' | 'nueva', string][] : []),
    ['ordenes', 'Órdenes y recepción conforme'],
  ];
  const [tab, setTab] = useState(pestanas[0][0]);
  const [borrador, setBorrador] = useState<Borrador | null>(null);
  if (isLoading) return <Cargando />;
  if (error || !inv) return <ErrorCaja error={error} reintentar={refetch} />;
  const nuevo = (items: Linea[] = [{ insumo_id: '', cantidad: '1', precio: '' }], descripcion = ''): Borrador =>
    ({ codigo: '', proveedor: '', tipo: TIPOS_OC[0], fecha: inv.hoy, descripcion, items });
  return (
    <div className="space-y-4">
      <Pestanas valor={tab} opciones={pestanas} onCambio={setTab} />
      {tab === 'sugerencias' && <Sugerencias inv={inv} onCrear={(items) => { setBorrador(nuevo(items, 'Generada desde sugerencias de compra')); setTab('nueva'); }} />}
      {tab === 'nueva' && <NuevaOC inv={inv} b={borrador ?? nuevo()} setB={setBorrador} limpiar={() => setBorrador(nuevo())} />}
      {tab === 'ordenes' && <Ordenes inv={inv} irANueva={puede('compras') ? () => setTab('nueva') : undefined} />}
    </div>
  );
}

function Sugerencias({ inv, onCrear }: { inv: Inventario; onCrear: (items: Linea[]) => void }) {
  const { perfil } = useSesion();
  const sg = useMemo(() => sugerenciasCompra(inv, inv.hoy), [inv]);
  const [sel, setSel] = useState<Record<string, boolean>>({});
  const [cant, setCant] = useState<Record<string, number>>({});
  const q = (x: Sugerencia) => cant[x.insumo.id] ?? x.sugerido;
  const elegidas = sg.filter((x) => sel[x.insumo.id]);
  const estimado = elegidas.reduce((s, x) => s + (x.insumo.precio_unitario ?? 0) * q(x), 0);
  const motivo = { sin_stock: ['rojo', 'Sin stock'], bajo_minimo: ['ambar', 'Bajo el mínimo'], cobertura: ['ambar', 'Cobertura insuficiente'] } as const;
  const excel = () => exportarExcel({
    titulo: 'Sugerencia de compra', subtitulo: `Cobertura objetivo: ${inv.parametros.meses_cobertura} meses`,
    columnas: ['Insumo', 'Situación', 'Stock', 'Mínimo', 'Consumo/mes', 'En OC pendiente', 'Comprar', 'Unidad', 'Último precio neto', 'Estimado neto'],
    filas: sg.map((x) => [x.insumo.nombre, motivo[x.motivo][1], x.stock, x.insumo.stock_minimo, x.consumoMensual, x.pendienteOC, q(x), x.insumo.unidad, x.insumo.precio_unitario ?? null, x.insumo.precio_unitario ? Math.round(x.insumo.precio_unitario * q(x)) : null]),
  }, inv.parametros, perfil!.nombre);
  if (!sg.length) return <Tarjeta><Vacio titulo="No hay compras sugeridas" texto="Todos los insumos tienen stock sobre el mínimo y para los meses de cobertura definidos." /></Tarjeta>;
  return (
    <Tarjeta>
      <Aviso>Insumos sin stock, bajo el mínimo o que no alcanzan para <strong>{inv.parametros.meses_cobertura} meses</strong> de consumo. Sugerido = máx(consumo mensual × meses, stock mínimo) − stock vigente − lo pendiente en OC. El precio es el último registrado en una recepción conforme o en la hoja de precios.</Aviso>
      <div className="mt-3">
        <Tabla>
          <thead><tr><th><input type="checkbox" aria-label="Seleccionar todos" className="h-5 w-5 accent-acento-600" checked={elegidas.length === sg.length} onChange={(e) => setSel(Object.fromEntries(sg.map((x) => [x.insumo.id, e.target.checked])))} /></th>
            <th>Insumo</th><th className="!text-right">Stock</th><th className="!text-right">Mínimo</th><th className="!text-right">Consumo/mes</th><th className="!text-right">Cobertura</th><th className="!text-right">En OC</th><th className="!text-right">Comprar</th><th className="!text-right">Último precio</th><th className="!text-right">Estimado</th></tr></thead>
          <tbody>{sg.map((x) => (
            <tr key={x.insumo.id}>
              <td><input type="checkbox" className="h-5 w-5 accent-acento-600" aria-label={`Seleccionar ${x.insumo.nombre}`} checked={!!sel[x.insumo.id]} onChange={(e) => setSel({ ...sel, [x.insumo.id]: e.target.checked })} /></td>
              <td><Link to={`/insumo/${x.insumo.id}`} className="font-semibold hover:underline">{x.insumo.nombre}</Link><div><Insignia tono={motivo[x.motivo][0]}>{motivo[x.motivo][1]}</Insignia></div></td>
              <Num>{fNum(x.stock)}</Num><Num>{fNum(x.insumo.stock_minimo)}</Num><Num>{fNum(x.consumoMensual)}</Num><Num>{x.coberturaDias === null ? '—' : `${x.coberturaDias} d`}</Num><Num>{x.pendienteOC ? fNum(x.pendienteOC) : '—'}</Num>
              <td className="text-right"><input type="number" min={1} value={q(x)} aria-label={`Cantidad a comprar de ${x.insumo.nombre}`} onChange={(e) => setCant({ ...cant, [x.insumo.id]: Math.max(1, Number(e.target.value)) })} className="min-h-10 w-24 rounded-lg border border-grafito-300 bg-white px-2 text-right dark:border-grafito-700 dark:bg-grafito-950" /> <span className="text-xs text-grafito-500">{x.insumo.unidad}</span></td>
              <Num>{x.insumo.precio_unitario ? fPeso(x.insumo.precio_unitario) : '—'}</Num><Num>{x.insumo.precio_unitario ? fPeso(x.insumo.precio_unitario * q(x)) : '—'}</Num>
            </tr>))}</tbody>
        </Tabla>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <span><strong>{elegidas.length}</strong> seleccionados · estimado neto <strong>{fPeso(estimado)}</strong> <span className="text-sm text-grafito-500">(sin IVA; los insumos sin precio no suman)</span></span>
        <div className="flex gap-2">
          <Boton onClick={excel}><FileSpreadsheet className="h-5 w-5" />Excel</Boton>
          <Boton variante="primario" disabled={!elegidas.length} onClick={() => onCrear(elegidas.map((x) => ({ insumo_id: x.insumo.id, cantidad: String(q(x)), precio: x.insumo.precio_unitario ? String(Math.round(x.insumo.precio_unitario)) : '' })))}>
            <ShoppingCart className="h-5 w-5" />Crear orden de compra
          </Boton>
        </div>
      </div>
    </Tarjeta>
  );
}

function NuevaOC({ inv, b, setB, limpiar }: { inv: Inventario; b: Borrador; setB: (b: Borrador) => void; limpiar: () => void }) {
  const nav = useNavigate();
  const [falta, setFalta] = useState<string | null>(null);
  const op = useOperacion(() => api().crearOC({
    codigo: b.codigo.trim().toUpperCase(), proveedor: b.proveedor, tipo: b.tipo, fecha: b.fecha, descripcion: b.descripcion,
    items: b.items.filter((x) => x.insumo_id).map((x) => ({ insumo_id: x.insumo_id, cantidad: Number(x.cantidad), precio_unitario: Number(x.precio) })),
  }), { ok: 'Orden de compra guardada', despues: (id) => { limpiar(); nav(`/compras/${id}`); } });
  const neto = b.items.reduce((s, x) => s + (Number(x.cantidad) || 0) * (Number(x.precio) || 0), 0);
  const linea = (k: number, cambio: Partial<Linea>) => setB({ ...b, items: b.items.map((x, j) => (j === k ? { ...x, ...cambio } : x)) });
  const guardar = () => {
    setFalta(null);
    const items = b.items.filter((x) => x.insumo_id);
    if (!RE_OC.test(b.codigo.trim().toUpperCase())) return setFalta('El N° de OC no tiene el formato de Mercado Público (ej.: 1666-717-TD26).');
    if (b.proveedor.trim().length < 3) return setFalta('Ingrese el proveedor.');
    if (!items.length) return setFalta('Agregue al menos un insumo.');
    if (new Set(items.map((x) => x.insumo_id)).size !== items.length) return setFalta('Hay un insumo repetido: júntelo en una sola línea.');
    const mala = items.find((x) => !(Number(x.cantidad) > 0) || !(Number(x.precio) > 0));
    if (mala) return setFalta(`${inv.insumo(mala.insumo_id)?.nombre}: revise la cantidad y el precio unitario.`);
    op.mutate(undefined);
  };
  return (
    <Tarjeta titulo="Nueva orden de compra">
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Campo etiqueta="N° OC Mercado Público" ayuda="Ej.: 1666-717-TD26"><Entrada value={b.codigo} onChange={(e) => setB({ ...b, codigo: e.target.value.toUpperCase() })} autoCapitalize="characters" placeholder="1666-000-AG26" /></Campo>
          <Campo etiqueta="Proveedor"><Entrada value={b.proveedor} onChange={(e) => setB({ ...b, proveedor: e.target.value })} list="provs" /><datalist id="provs">{[...new Set(inv.ocs.map((o) => o.proveedor))].sort().map((p) => <option key={p} value={p} />)}</datalist></Campo>
          <Campo etiqueta="Tipo de compra"><Selector value={b.tipo} onChange={(e) => setB({ ...b, tipo: e.target.value })}>{TIPOS_OC.map((t) => <option key={t}>{t}</option>)}</Selector></Campo>
          <Campo etiqueta="Fecha OC"><Entrada type="date" max={inv.hoy} value={b.fecha} onChange={(e) => setB({ ...b, fecha: e.target.value })} /></Campo>
        </div>
        <Tabla>
          <thead><tr><th>Insumo</th><th className="!text-right">Cantidad</th><th className="!text-right">Precio unit. neto</th><th className="!text-right">Subtotal</th><th /></tr></thead>
          <tbody>{b.items.map((x, k) => (
            <tr key={k}>
              <td><select value={x.insumo_id} aria-label="Insumo" className="min-h-10 max-w-xs rounded-lg border border-grafito-300 bg-white px-2 dark:border-grafito-700 dark:bg-grafito-950"
                onChange={(e) => { const i = inv.insumo(e.target.value); linea(k, { insumo_id: e.target.value, precio: x.precio || (i?.precio_unitario ? String(Math.round(i.precio_unitario)) : '') }); }}>
                <option value="">Seleccione…</option>{inv.insumos.filter((i) => i.activo).sort((a, c) => a.nombre.localeCompare(c.nombre)).map((i) => <option key={i.id} value={i.id}>{i.nombre}</option>)}
              </select></td>
              <td className="text-right"><input type="number" min={1} value={x.cantidad} aria-label="Cantidad" onChange={(e) => linea(k, { cantidad: e.target.value })} className="min-h-10 w-24 rounded-lg border border-grafito-300 bg-white px-2 text-right dark:border-grafito-700 dark:bg-grafito-950" /> <span className="text-xs text-grafito-500">{inv.insumo(x.insumo_id)?.unidad}</span></td>
              <td className="text-right"><input type="number" min={0} value={x.precio} aria-label="Precio unitario" onChange={(e) => linea(k, { precio: e.target.value })} className="min-h-10 w-28 rounded-lg border border-grafito-300 bg-white px-2 text-right dark:border-grafito-700 dark:bg-grafito-950" /></td>
              <Num>{fPeso((Number(x.cantidad) || 0) * (Number(x.precio) || 0))}</Num>
              <td><Boton variante="fantasma" aria-label="Quitar fila" onClick={() => setB({ ...b, items: b.items.length > 1 ? b.items.filter((_, j) => j !== k) : [{ insumo_id: '', cantidad: '1', precio: '' }] })}><Trash2 className="h-4 w-4" /></Boton></td>
            </tr>))}</tbody>
          <tfoot>
            <tr><td colSpan={3}>Neto</td><Num>{fPeso(neto)}</Num><td /></tr>
            <tr><td colSpan={3}>IVA 19 %</td><Num>{fPeso(neto * 0.19)}</Num><td /></tr>
            <tr><td colSpan={3}>Total</td><Num>{fPeso(neto * 1.19)}</Num><td /></tr>
          </tfoot>
        </Tabla>
        <Boton onClick={() => setB({ ...b, items: [...b.items, { insumo_id: '', cantidad: '1', precio: '' }] })}><Plus className="h-5 w-5" />Agregar insumo</Boton>
        <Campo etiqueta="Observación"><Entrada value={b.descripcion} onChange={(e) => setB({ ...b, descripcion: e.target.value })} maxLength={300} placeholder="Ej.: compra por stock crítico de diciembre" /></Campo>
        {(falta || op.error) && <Aviso tono="rojo">{falta ?? op.error?.message}</Aviso>}
        <div className="flex gap-2"><Boton onClick={limpiar}>Limpiar</Boton><Boton variante="primario" className="flex-1" cargando={op.isPending} onClick={guardar}>Guardar orden de compra</Boton></div>
      </div>
    </Tarjeta>
  );
}

function Ordenes({ inv, irANueva }: { inv: Inventario; irANueva?: () => void }) {
  const [filtro, setFiltro] = useState('pendientes');
  const lista = inv.ocs.filter((o) => filtro === 'todas' || (filtro === 'pendientes' ? o.estado === 'emitida' || o.estado === 'parcial' : filtro === 'recibidas' ? o.estado === 'recepcionada' : o.estado === 'historica'));
  return (
    <div className="space-y-3">
      <div className="max-w-xs"><Campo etiqueta="Mostrar"><Selector value={filtro} onChange={(e) => setFiltro(e.target.value)}>
        <option value="pendientes">Pendientes de recibir</option><option value="recibidas">Con recepción conforme</option><option value="historicas">Históricas (Excel)</option><option value="todas">Todas</option>
      </Selector></Campo></div>
      {lista.length ? (
        <Tarjeta className="!p-0"><ul className="divide-y divide-grafito-100 dark:divide-grafito-800">
          {lista.map((o) => { const n = inv.ocItems.filter((x) => x.oc_id === o.id).length; return (
            <li key={o.id}><Link to={`/compras/${o.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-grafito-50 dark:hover:bg-grafito-800">
              <div className="min-w-0 flex-1"><div className="font-semibold">OC {o.codigo_mp ?? 'sin código'}</div><div className="truncate text-sm text-grafito-500">{o.proveedor} · {fFecha(o.fecha)}{o.tipo ? ` · ${o.tipo}` : ''}{n ? ` · ${n} insumos` : ''}</div>{o.descripcion && <div className="truncate text-sm text-grafito-500">{o.descripcion}</div>}</div>
              <div className="text-right"><div className="font-bold tabular-nums">{fPeso(o.monto_total)}</div><Insignia tono={TONO_OC[o.estado]}>{ESTADOS_OC[o.estado]}</Insignia></div>
            </Link></li>); })}
        </ul></Tarjeta>
      ) : <Tarjeta><Vacio titulo="No hay órdenes en esta vista" texto={filtro === 'pendientes' ? 'No hay OC pendientes de recibir.' : 'Cambie el filtro.'} accion={irANueva && <Boton variante="primario" onClick={irANueva}>Nueva orden de compra</Boton>} /></Tarjeta>}
    </div>
  );
}
