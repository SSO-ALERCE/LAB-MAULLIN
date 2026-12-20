import { useMemo, useState } from 'react';
import { InsigniaVenc } from '../components/comunes';
import { Aviso, Boton, Campo, Cargando, Entrada, ErrorCaja, Num, Selector, Tabla, Tarjeta, Vacio } from '../components/ui';
import { api, useInventario, useOperacion } from '../lib/contexto';
import { fNum } from '../lib/formato';
import { ordenFefo } from '../lib/stock';

export default function Toma() {
  const { inv, isLoading, error, refetch } = useInventario();
  const [cat, setCat] = useState('');
  const [conteo, setConteo] = useState<Record<string, string>>({});
  const [obs, setObs] = useState('');
  const lotes = useMemo(() => {
    if (!inv) return [];
    return inv.lotes
      .filter((l) => { const i = inv.insumo(l.insumo_id)!; return i.activo && (!cat || String(i.categoria_id) === cat) && ((inv.sLote.get(l.id) ?? 0) !== 0 || conteo[l.id] !== undefined); })
      .sort((a, b) => inv.insumo(a.insumo_id)!.nombre.localeCompare(inv.insumo(b.insumo_id)!.nombre) || ordenFefo(a, b));
  }, [inv, cat, conteo]);
  const contados = Object.entries(conteo).filter(([, v]) => v !== '');
  const op = useOperacion(() => api().toma(contados.map(([lote_id, v]) => ({ lote_id, contado: Number(v) })), obs), {
    ok: (n) => (n ? `Toma registrada: ${n} ajustes` : 'Toma registrada: sin diferencias'), despues: () => setConteo({}),
  });
  if (isLoading) return <Cargando />;
  if (error || !inv) return <ErrorCaja error={error} reintentar={refetch} />;
  const difs = contados.filter(([id, v]) => Number(v) !== (inv.sLote.get(id) ?? 0));
  return (
    <div className="space-y-4">
      <Tarjeta titulo="Toma de inventario">
        <p className="mb-3 text-sm text-grafito-500">Cuente físicamente cada lote y anote la cantidad. Deje en blanco los que no contó. Por cada diferencia se registra un ajuste (el historial anterior no se modifica).</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Campo etiqueta="Categoría"><Selector value={cat} onChange={(e) => setCat(e.target.value)}><option value="">Todas</option>{inv.categorias.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</Selector></Campo>
          <Campo etiqueta="Observación"><Entrada value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Ej.: toma mensual diciembre" /></Campo>
        </div>
      </Tarjeta>
      {lotes.length ? (
        <Tabla>
          <thead><tr><th>Insumo</th><th>Lote</th><th>Vencimiento</th><th className="!text-right">Sistema</th><th className="!text-right">Contado</th><th className="!text-right">Diferencia</th></tr></thead>
          <tbody>{lotes.map((l) => { const i = inv.insumo(l.insumo_id)!, st = inv.sLote.get(l.id) ?? 0, v = conteo[l.id] ?? '', d = v === '' ? null : Number(v) - st; return (
            <tr key={l.id}>
              <td className="max-w-[16rem] truncate">{i.nombre}</td><td>{l.lote}</td><td><InsigniaVenc venc={l.vencimiento} inv={inv} /></td><Num>{fNum(st)}</Num>
              <td className="text-right"><input type="number" min={0} inputMode="decimal" aria-label={`Contado ${i.nombre} lote ${l.lote}`} value={v} onChange={(e) => setConteo((c) => ({ ...c, [l.id]: e.target.value }))}
                className="min-h-10 w-24 rounded-lg border border-grafito-300 bg-white px-2 text-right dark:border-grafito-700 dark:bg-grafito-950" /></td>
              <Num className={d ? (d < 0 ? 'text-red-700 dark:text-red-300' : 'text-emerald-700 dark:text-emerald-300') : ''}>{d === null ? '' : (d > 0 ? '+' : '') + fNum(d)}</Num>
            </tr>); })}</tbody>
        </Tabla>
      ) : <Tarjeta><Vacio titulo="No hay lotes con stock en esta categoría" /></Tarjeta>}
      {op.error && <Aviso tono="rojo">{op.error.message}</Aviso>}
      <div className="sticky bottom-20 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-grafito-200 bg-white p-3 shadow-lg dark:border-grafito-700 dark:bg-grafito-900 md:bottom-4">
        <span>{contados.length} lotes contados · <strong>{difs.length}</strong> con diferencia</span>
        <Boton variante="primario" disabled={!contados.length} cargando={op.isPending} onClick={() => op.mutate(undefined)}>Registrar toma</Boton>
      </div>
    </div>
  );
}
