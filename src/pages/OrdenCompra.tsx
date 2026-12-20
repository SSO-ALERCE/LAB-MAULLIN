import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, FileDown } from 'lucide-react';
import type { Recepcion } from '../api/tipos';
import { ESTADOS_OC } from '../api/tipos';
import { Aviso, Boton, Campo, Cargando, Entrada, ErrorCaja, Insignia, Num, Tabla, Tarjeta, Vacio } from '../components/ui';
import { api, type Inventario, useInventario, useOperacion, useSesion } from '../lib/contexto';
import { exportarPdf } from '../lib/exportar';
import { fFecha, fFechaHora, fNum, fPeso } from '../lib/formato';
import { TONO_OC } from './Compras';

export default function OrdenCompra() {
  const { id = '' } = useParams();
  const { puede } = useSesion();
  const { inv, isLoading, error, refetch } = useInventario();
  if (isLoading) return <Cargando />;
  if (error || !inv) return <ErrorCaja error={error} reintentar={refetch} />;
  const o = inv.ocs.find((x) => x.id === id);
  if (!o) return <Tarjeta><Vacio titulo="No se encontró la orden de compra" accion={<Link to="/compras"><Boton>Volver</Boton></Link>} /></Tarjeta>;
  const items = inv.ocItems.filter((x) => x.oc_id === o.id);
  const recepciones = inv.recepciones.filter((r) => r.oc_id === o.id);
  const neto = items.reduce((s, x) => s + x.cantidad * x.precio_unitario, 0);
  const pendiente = o.estado === 'emitida' || o.estado === 'parcial';
  return (
    <div className="space-y-4">
      <Link to="/compras" className="inline-flex items-center gap-1 text-sm font-semibold text-acento-700 dark:text-acento-300"><ArrowLeft className="h-4 w-4" />Compras</Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">OC {o.codigo_mp ?? 'sin código'}</h1>
          <p className="text-grafito-500">{o.proveedor}{o.tipo ? ` · ${o.tipo}` : ''} · {fFecha(o.fecha)}{o.n_orden_interna ? ` · N° orden interna ${o.n_orden_interna}` : ''}</p>
          {o.descripcion && <p className="text-sm text-grafito-500">{o.descripcion}</p>}
        </div>
        <div className="text-right"><div className="text-2xl font-bold tabular-nums">{fPeso(o.monto_total)}</div><Insignia tono={TONO_OC[o.estado]}>{ESTADOS_OC[o.estado]}</Insignia></div>
      </div>
      {o.estado === 'historica' ? <Aviso>Orden importada de la hoja «Orden de compras» del Excel. No trae el detalle por insumo, por lo que se usa solo como referencia de proveedor y monto.</Aviso> : (
        <Tabla>
          <thead><tr><th>Insumo</th><th className="!text-right">Pedido</th><th className="!text-right">Recibido</th><th className="!text-right">Pendiente</th><th className="!text-right">Precio unit. neto</th><th className="!text-right">Subtotal</th></tr></thead>
          <tbody>{items.map((x) => { const i = inv.insumo(x.insumo_id)!, p = x.cantidad - x.cantidad_recibida; return (
            <tr key={x.id}><td>{i.nombre}</td><Num>{fNum(x.cantidad)}</Num><Num>{fNum(x.cantidad_recibida)}</Num><td className="text-right"><Insignia tono={p > 0 ? 'ambar' : 'verde'}>{fNum(p)}</Insignia></td><Num>{fPeso(x.precio_unitario)}</Num><Num>{fPeso(x.cantidad * x.precio_unitario)}</Num></tr>); })}</tbody>
          <tfoot><tr><td colSpan={5}>Total con IVA</td><Num>{fPeso(neto * 1.19)}</Num></tr></tfoot>
        </Tabla>
      )}
      {pendiente && (puede('recepcion') ? <FormRecepcion inv={inv} ocId={o.id} /> : <Aviso>Su usuario no tiene permiso para registrar la recepción conforme.</Aviso>)}
      {recepciones.length > 0 && (
        <Tarjeta titulo="Recepciones registradas">
          <ul className="divide-y divide-grafito-100 dark:divide-grafito-800">
            {recepciones.map((r) => { const ri = inv.recepcionItems.filter((x) => x.recepcion_id === r.id); return (
              <li key={r.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-0 flex-1"><div className="font-semibold">{fFechaHora(r.creado_en)} · {inv.perfilDe(r.usuario_id)?.nombre}</div><div className="text-sm text-grafito-500">{ri.map((x) => `${inv.insumo(x.insumo_id)!.nombre} ×${fNum(x.cantidad)} (lote ${inv.lote(x.lote_id)?.lote})`).join(' · ')}</div></div>
                <div className="tabular-nums font-semibold">{fPeso(ri.reduce((s, x) => s + x.cantidad * x.precio_unitario, 0) * 1.19)}</div>
                <ActaBoton inv={inv} rec={r} />
              </li>); })}
          </ul>
        </Tarjeta>
      )}
    </div>
  );
}

function ActaBoton({ inv, rec }: { inv: Inventario; rec: Recepcion }) {
  const { perfil } = useSesion();
  const o = inv.ocs.find((x) => x.id === rec.oc_id)!;
  const ri = inv.recepcionItems.filter((x) => x.recepcion_id === rec.id);
  const neto = ri.reduce((s, x) => s + x.cantidad * x.precio_unitario, 0);
  const quien = inv.perfilDe(rec.usuario_id);
  const pdf = () => exportarPdf({
    titulo: `Acta de recepción conforme · OC ${o.codigo_mp}`,
    subtitulo: `${o.proveedor}${o.tipo ? ` · ${o.tipo}` : ''} · recepción ${fFechaHora(rec.creado_en)}${rec.observacion ? ` · ${rec.observacion}` : ''}`,
    columnas: ['Insumo', 'Lote', 'Vence', 'Cantidad', 'Precio unit. neto', 'Subtotal neto'],
    filas: ri.map((x) => { const i = inv.insumo(x.insumo_id)!, l = inv.lote(x.lote_id)!; return [i.nombre, l.lote, fFecha(l.vencimiento), `${fNum(x.cantidad)} ${i.unidad}`, fPeso(x.precio_unitario), fPeso(x.cantidad * x.precio_unitario)]; }),
    total: [`Neto ${fPeso(neto)} · IVA ${fPeso(neto * 0.19)}`, null, null, null, null, `Total ${fPeso(neto * 1.19)}`],
  }, inv.parametros, perfil!.nombre, {
    nombreArchivo: `acta-recepcion-${o.codigo_mp}`,
    nota: 'Se declara que los insumos detallados fueron recibidos conformes en cantidad, calidad, vencimiento y cadena de frío.',
    firmas: [{ rotulo: 'Recibe conforme', nombre: quien?.nombre ?? '', cargo: quien?.cargo ?? '' }, { rotulo: 'V°B° jefatura de laboratorio', nombre: '', cargo: '' }],
  });
  return <Boton onClick={pdf}><FileDown className="h-4 w-4" />Acta PDF</Boton>;
}

function FormRecepcion({ inv, ocId }: { inv: Inventario; ocId: string }) {
  const items = inv.ocItems.filter((x) => x.oc_id === ocId && x.cantidad_recibida < x.cantidad);
  const [v, setV] = useState<Record<number, { cant: string; lote: string; venc: string; precio: string }>>(() =>
    Object.fromEntries(items.map((x) => [x.id, { cant: String(x.cantidad - x.cantidad_recibida), lote: '', venc: '', precio: String(x.precio_unitario) }])));
  const [obs, setObs] = useState('');
  const [ok, setOk] = useState(false);
  const [falta, setFalta] = useState<string | null>(null);
  const lineas = items.filter((x) => Number(v[x.id]?.cant) > 0);
  const op = useOperacion(() => api().recepcion(ocId, lineas.map((x) => ({
    oc_item_id: x.id, cantidad: Number(v[x.id].cant), lote: v[x.id].lote.trim().toUpperCase(), vencimiento: v[x.id].venc || null, precio_unitario: Number(v[x.id].precio),
  })), obs), { ok: 'Recepción conforme registrada' });
  const cambiar = (id: number, c: Partial<(typeof v)[number]>) => setV({ ...v, [id]: { ...v[id], ...c } });
  const registrar = () => {
    setFalta(null);
    if (!lineas.length) return setFalta('Indique al menos una cantidad recibida.');
    for (const x of lineas) {
      const i = inv.insumo(x.insumo_id)!, f = v[x.id];
      if (Number(f.cant) > x.cantidad - x.cantidad_recibida) return setFalta(`${i.nombre}: la cantidad recibida supera lo pendiente.`);
      if (!f.lote.trim()) return setFalta(`${i.nombre}: ingrese el N° de lote.`);
      const existe = inv.lotes.find((l) => l.insumo_id === i.id && l.lote === f.lote.trim().toUpperCase());
      if (!existe && !f.venc) return setFalta(`${i.nombre}: el lote es nuevo, ingrese su vencimiento.`);
      if (!(Number(f.precio) > 0)) return setFalta(`${i.nombre}: ingrese el precio unitario.`);
    }
    if (!ok) return setFalta('Marque la declaración de recepción conforme.');
    op.mutate(undefined);
  };
  return (
    <Tarjeta titulo="Registrar recepción conforme">
      <p className="mb-3 text-sm text-grafito-500">Anote lo que llegó físicamente. Cada línea crea un ingreso al inventario con su lote y vencimiento, vinculado a esta OC. El precio queda como referencia para las próximas compras. Deje en 0 lo que no llegó (recepción parcial).</p>
      <Tabla>
        <thead><tr><th>Insumo</th><th className="!text-right">Pendiente</th><th className="!text-right">Recibido ahora</th><th>Lote</th><th>Vencimiento</th><th className="!text-right">Precio unit. neto</th></tr></thead>
        <tbody>{items.map((x) => { const i = inv.insumo(x.insumo_id)!, f = v[x.id]; const lotes = inv.lotes.filter((l) => l.insumo_id === i.id); return (
          <tr key={x.id}>
            <td>{i.nombre}<div className="text-xs text-grafito-500">{i.unidad}</div></td><Num>{fNum(x.cantidad - x.cantidad_recibida)}</Num>
            <td className="text-right"><input type="number" min={0} value={f.cant} aria-label={`Recibido de ${i.nombre}`} onChange={(e) => cambiar(x.id, { cant: e.target.value })} className="min-h-10 w-24 rounded-lg border border-grafito-300 bg-white px-2 text-right dark:border-grafito-700 dark:bg-grafito-950" /></td>
            <td><input value={f.lote} list={`lotes-${x.id}`} aria-label={`Lote de ${i.nombre}`} placeholder="N° lote" onChange={(e) => { const l = lotes.find((y) => y.lote === e.target.value.trim().toUpperCase()); cambiar(x.id, { lote: e.target.value, venc: l?.vencimiento ?? f.venc }); }} className="min-h-10 w-36 rounded-lg border border-grafito-300 bg-white px-2 uppercase dark:border-grafito-700 dark:bg-grafito-950" />
              <datalist id={`lotes-${x.id}`}>{lotes.map((l) => <option key={l.id} value={l.lote}>vence {fFecha(l.vencimiento)}</option>)}</datalist></td>
            <td><input type="date" min={inv.hoy} value={f.venc} aria-label={`Vencimiento de ${i.nombre}`} onChange={(e) => cambiar(x.id, { venc: e.target.value })} className="min-h-10 rounded-lg border border-grafito-300 bg-white px-2 dark:border-grafito-700 dark:bg-grafito-950" /></td>
            <td className="text-right"><input type="number" min={0} value={f.precio} aria-label={`Precio de ${i.nombre}`} onChange={(e) => cambiar(x.id, { precio: e.target.value })} className="min-h-10 w-28 rounded-lg border border-grafito-300 bg-white px-2 text-right dark:border-grafito-700 dark:bg-grafito-950" /></td>
          </tr>); })}</tbody>
      </Tabla>
      <div className="mt-4 space-y-4">
        <Campo etiqueta="Observación"><Entrada value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Ej.: llegó con cadena de frío OK; faltan 2 cajas" /></Campo>
        <label className="flex items-start gap-3"><input type="checkbox" className="mt-1 h-5 w-5 flex-none accent-acento-600" checked={ok} onChange={(e) => setOk(e.target.checked)} /><span>Declaro que los insumos indicados se recibieron conformes en cantidad, calidad, vencimiento y cadena de frío.</span></label>
        {(falta || op.error) && <Aviso tono="rojo">{falta ?? op.error?.message}</Aviso>}
        <Boton variante="primario" grande className="w-full" cargando={op.isPending} onClick={registrar}><CheckCircle2 className="h-6 w-6" />Registrar recepción conforme</Boton>
      </div>
    </Tarjeta>
  );
}
