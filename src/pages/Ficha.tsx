import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowDownToLine, ArrowLeft, ArrowUpFromLine, Pencil, QrCode, Snowflake } from 'lucide-react';
import { EditorInsumo, InsigniaVenc, TablaMovimientos } from '../components/comunes';
import { Aviso, Boton, Campo, Cargando, Entrada, ErrorCaja, Insignia, Modal, Num, Tabla, Tarjeta, Vacio } from '../components/ui';
import { api, useInventario, useOperacion, useSesion } from '../lib/contexto';
import { fNum, fPeso } from '../lib/formato';
import { ordenFefo, semaforo } from '../lib/stock';

export default function Ficha() {
  const { id = '' } = useParams();
  const { puede } = useSesion();
  const { inv, isLoading, error, refetch } = useInventario();
  const [editar, setEditar] = useState(false);
  const [baja, setBaja] = useState<string | null>(null);
  if (isLoading) return <Cargando />;
  if (error || !inv) return <ErrorCaja error={error} reintentar={refetch} />;
  const i = inv.insumo(id);
  if (!i) return <Tarjeta><Vacio titulo="Insumo no encontrado" accion={<Link to="/inventario"><Boton>Ver inventario</Boton></Link>} /></Tarjeta>;
  const s = semaforo(i, inv.lotes, inv.sLote, inv.hoy, inv.parametros.dias_por_vencer);
  const lotes = inv.lotes.filter((l) => l.insumo_id === i.id).sort(ordenFefo);
  const idsLotes = new Set(lotes.map((l) => l.id));
  const movs = inv.movimientos.filter((m) => idsLotes.has(m.lote_id)).slice(-60).reverse();
  return (
    <div className="space-y-4">
      <Link to="/inventario" className="inline-flex items-center gap-1 text-sm font-semibold text-acento-700 dark:text-acento-300"><ArrowLeft className="h-4 w-4" />Inventario</Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{i.nombre} {i.requiere_frio && <Snowflake className="inline h-5 w-5 text-acento-600" aria-label="Requiere frío" />}</h1>
          <p className="text-grafito-500">{inv.categoria(i.categoria_id)} · {i.codigo} · mínimo {fNum(i.stock_minimo)} {i.unidad}{i.precio_unitario ? ` · ${fPeso(i.precio_unitario)} c/u neto` : ''}</p>
          {i.nombre_excel && i.nombre_excel !== i.nombre && <p className="text-xs text-grafito-400">En el Excel: {i.nombre_excel}</p>}
        </div>
        <div className="text-right"><div className="text-3xl font-bold tabular-nums">{fNum(s.stock)} <span className="text-base font-normal text-grafito-500">{i.unidad}</span></div><Insignia tono={s.color}>{s.texto}</Insignia></div>
      </div>
      <div className="flex flex-wrap gap-2">
        {puede('retirar') && <Link to={`/retiro?ins=${i.id}`}><Boton variante="primario"><ArrowDownToLine className="h-5 w-5" />Retirar</Boton></Link>}
        {puede('ingresar') && <Link to={`/ingreso?ins=${i.id}`}><Boton><ArrowUpFromLine className="h-5 w-5" />Ingresar</Boton></Link>}
        {puede('etiquetas') && <Link to={`/etiquetas?ins=${i.id}`}><Boton><QrCode className="h-5 w-5" />Etiqueta QR</Boton></Link>}
        {puede('admin') && <Boton onClick={() => setEditar(true)}><Pencil className="h-5 w-5" />Editar</Boton>}
      </div>
      <Tarjeta titulo="Lotes (orden FEFO: primero el que vence antes)">
        {lotes.length ? (
          <Tabla>
            <thead><tr><th>Lote</th><th>Vencimiento</th><th className="!text-right">Stock</th>{puede('toma') && <th />}</tr></thead>
            <tbody>{lotes.map((l) => { const st = inv.sLote.get(l.id) ?? 0; return (
              <tr key={l.id} className={st <= 0 ? 'opacity-50' : ''}>
                <td className="font-medium">{l.lote}</td><td><InsigniaVenc venc={l.vencimiento} inv={inv} /></td><Num>{fNum(st)}</Num>
                {puede('toma') && <td>{st > 0 && <Boton variante="fantasma" onClick={() => setBaja(l.id)}>Dar de baja</Boton>}</td>}
              </tr>); })}</tbody>
          </Tabla>
        ) : <Vacio titulo="Sin lotes" texto="Este insumo aún no tiene ingresos." />}
      </Tarjeta>
      <Tarjeta titulo="Últimos movimientos">
        {movs.length ? <TablaMovimientos inv={inv} movs={movs} conInsumo={false} /> : <Vacio titulo="Sin movimientos" />}
      </Tarjeta>
      {editar && <EditorInsumo inv={inv} insumo={i} onCerrar={() => setEditar(false)} />}
      {baja && <ModalBaja loteId={baja} onCerrar={() => setBaja(null)} />}
    </div>
  );
}

function ModalBaja({ loteId, onCerrar }: { loteId: string; onCerrar: () => void }) {
  const { inv } = useInventario();
  const [cant, setCant] = useState('');
  const [motivo, setMotivo] = useState('');
  const op = useOperacion(() => api().baja(loteId, Number(cant), motivo), { ok: 'Baja registrada', despues: onCerrar });
  const l = inv!.lote(loteId)!;
  return (
    <Modal titulo={`Dar de baja · lote ${l.lote}`} onCerrar={onCerrar}
      pie={<><Boton onClick={onCerrar}>Cancelar</Boton><Boton variante="peligro" cargando={op.isPending} onClick={() => op.mutate(undefined)}>Registrar baja</Boton></>}>
      <p>Stock del lote: <strong>{fNum(inv!.sLote.get(loteId) ?? 0)}</strong>. La baja descuenta el material del inventario (vencido, roto, contaminado).</p>
      <Campo etiqueta="Cantidad"><Entrada type="number" min={1} inputMode="decimal" value={cant} onChange={(e) => setCant(e.target.value)} /></Campo>
      <Campo etiqueta="Motivo"><Entrada value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej.: lote vencido" /></Campo>
      {op.error && <Aviso tono="rojo">{op.error.message}</Aviso>}
    </Modal>
  );
}
