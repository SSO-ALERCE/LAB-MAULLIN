import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import QRCode from 'qrcode';
import { Printer } from 'lucide-react';
import { Boton, Campo, Cargando, ErrorCaja, Selector, Tarjeta, Vacio } from '../components/ui';
import { useInventario } from '../lib/contexto';

/** El QR lleva a la ficha del insumo: al escanearlo con la cámara del celular se abre la app ahí. */
const urlFicha = (id: string) => `${location.origin}${location.pathname}#/insumo/${id}`;

export default function Etiquetas() {
  const { inv, isLoading, error, refetch } = useInventario();
  const [params] = useSearchParams();
  const [cat, setCat] = useState('');
  const [sel, setSel] = useState<Record<string, boolean>>(() => (params.get('ins') ? { [params.get('ins')!]: true } : {}));
  const [qr, setQr] = useState<Record<string, string>>({});
  const lista = useMemo(() => (inv ? inv.insumos.filter((i) => i.activo && (!cat || String(i.categoria_id) === cat)).sort((a, b) => a.nombre.localeCompare(b.nombre)) : []), [inv, cat]);
  const elegidos = useMemo(() => (inv ? inv.insumos.filter((i) => sel[i.id]) : []), [inv, sel]);
  useEffect(() => {
    let vivo = true;
    Promise.all(elegidos.filter((i) => !qr[i.id]).map(async (i) => [i.id, await QRCode.toDataURL(urlFicha(i.id), { margin: 1, width: 240, errorCorrectionLevel: 'M' })] as const))
      .then((r) => { if (vivo && r.length) setQr((q) => ({ ...q, ...Object.fromEntries(r) })); });
    return () => { vivo = false; };
  }, [elegidos, qr]);
  if (isLoading) return <Cargando />;
  if (error || !inv) return <ErrorCaja error={error} reintentar={refetch} />;
  return (
    <div className="space-y-4">
      <Tarjeta titulo="Etiquetas QR" className="print:hidden" acciones={<Boton variante="primario" disabled={!elegidos.length} onClick={() => window.print()}><Printer className="h-5 w-5" />Imprimir {elegidos.length || ''}</Boton>}>
        <p className="mb-3 text-sm text-grafito-500">Pegue la etiqueta en el estante o caja. Al escanearla se abre la ficha del insumo, desde donde se puede retirar.</p>
        <div className="mb-3 grid gap-3 sm:grid-cols-2">
          <Campo etiqueta="Categoría"><Selector value={cat} onChange={(e) => setCat(e.target.value)}><option value="">Todas</option>{inv.categorias.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</Selector></Campo>
          <div className="flex items-end gap-2">
            <Boton onClick={() => setSel({ ...sel, ...Object.fromEntries(lista.map((i) => [i.id, true])) })}>Marcar todos</Boton>
            <Boton variante="fantasma" onClick={() => setSel({})}>Desmarcar</Boton>
          </div>
        </div>
        <div className="grid max-h-80 gap-1 overflow-y-auto sm:grid-cols-2">
          {lista.map((i) => (
            <label key={i.id} className="flex min-h-10 items-center gap-3 rounded-lg px-2 hover:bg-grafito-50 dark:hover:bg-grafito-800">
              <input type="checkbox" className="h-5 w-5 accent-acento-600" checked={!!sel[i.id]} onChange={(e) => setSel({ ...sel, [i.id]: e.target.checked })} />
              <span className="truncate">{i.nombre}</span>
            </label>
          ))}
        </div>
      </Tarjeta>
      {elegidos.length ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 print:grid-cols-3 print:gap-2">
          {elegidos.map((i) => (
            <div key={i.id} className="break-inside-avoid rounded-xl border border-grafito-300 bg-white p-3 text-center text-black">
              {qr[i.id] ? <img src={qr[i.id]} alt={`QR de ${i.nombre}`} className="mx-auto h-32 w-32" /> : <div className="mx-auto h-32 w-32 animate-pulse bg-grafito-100" />}
              <div className="mt-1 text-sm font-bold leading-tight">{i.nombre}</div>
              <div className="text-xs">{i.codigo} · {inv.categoria(i.categoria_id)}</div>
              <div className="text-[10px] text-grafito-500">Lab. Clínico · {inv.parametros.establecimiento}</div>
            </div>
          ))}
        </div>
      ) : <Tarjeta className="print:hidden"><Vacio titulo="No ha elegido insumos" texto="Marque en la lista los insumos que necesitan etiqueta." /></Tarjeta>}
    </div>
  );
}
