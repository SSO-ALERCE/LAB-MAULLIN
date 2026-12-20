import { useCallback, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Minus, Plus, QrCode, Search, Trash2 } from 'lucide-react';
import { InsigniaVenc, SelectorDestino } from '../components/comunes';
import { EscanerQR, hayEscaner, insumoDesdeQR } from '../components/EscanerQR';
import { Aviso, Boton, Campo, Cargando, Entrada, ErrorCaja, Tarjeta, Vacio } from '../components/ui';
import { api, useAviso, useInventario, useOperacion } from '../lib/contexto';
import { fNum, normalizar } from '../lib/formato';
import { asignarFefo, lotesDisponibles, redondear, StockInsuficiente } from '../lib/stock';

export default function Retiro() {
  const { inv, isLoading, error, refetch } = useInventario();
  const [params] = useSearchParams();
  const nav = useNavigate();
  const avisar = useAviso();
  const [carro, setCarro] = useState<{ ins: string; cant: number }[]>(() => (params.get('ins') ? [{ ins: params.get('ins')!, cant: 1 }] : []));
  const [buscar, setBuscar] = useState('');
  const [destino, setDestino] = useState<number | ''>('');
  const [motivo, setMotivo] = useState('');
  const [escaner, setEscaner] = useState(false);
  const [falta, setFalta] = useState<string | null>(null);

  const disponible = (id: string) => (inv ? redondear(lotesDisponibles(inv.lotes, inv.sLote, id, inv.hoy).reduce((s, l) => s + (inv.sLote.get(l.id) ?? 0), 0)) : 0);
  const agregar = useCallback((id: string) => {
    setCarro((c) => (c.some((x) => x.ins === id) ? c.map((x) => (x.ins === id ? { ...x, cant: x.cant + 1 } : x)) : [...c, { ins: id, cant: 1 }]));
    setBuscar('');
  }, []);
  const resultados = useMemo(() => {
    if (!inv || normalizar(buscar).length < 2) return [];
    const t = normalizar(buscar);
    return inv.insumos.filter((i) => i.activo && normalizar(`${i.nombre} ${i.codigo}`).includes(t)).slice(0, 8);
  }, [inv, buscar]);
  // Reparto FEFO de cada línea del carro (lo que se descontará de cada lote).
  const plan = useMemo(() => carro.map((x) => {
    if (!inv) return { ...x, lotes: [], error: null as string | null };
    try { return { ...x, lotes: asignarFefo(inv.lotes, inv.sLote, x.ins, x.cant, inv.hoy), error: null }; }
    catch (e) { return { ...x, lotes: [], error: e instanceof StockInsuficiente ? `Solo hay ${fNum(e.disponible)} disponibles (sin contar lotes vencidos).` : (e as Error).message }; }
  }), [carro, inv]);

  const op = useOperacion(
    () => api().retiro(plan.flatMap((p) => p.lotes.map((l) => ({ lote_id: l.lote.id, cantidad: l.cantidad }))), destino as number, motivo.trim() || undefined),
    { ok: (c) => `Retiro registrado: ${c}`, despues: (c) => nav(`/comprobante/${c}`, { replace: true }) },
  );
  const leido = useCallback((t: string) => {
    setEscaner(false);
    const i = inv && insumoDesdeQR(t, inv.insumos);
    if (i) { agregar(i.id); avisar(`${i.nombre} agregado`); } else avisar('La etiqueta no corresponde a un insumo del inventario', 'error');
  }, [inv, agregar, avisar]);

  if (isLoading) return <Cargando />;
  if (error || !inv) return <ErrorCaja error={error} reintentar={refetch} />;
  const confirmar = () => {
    setFalta(null);
    if (!carro.length) return setFalta('Agregue al menos un insumo.');
    if (plan.some((p) => p.error)) return setFalta('Corrija las cantidades marcadas en rojo.');
    if (!destino) return setFalta('Seleccione el servicio o establecimiento que recibe el material.');
    op.mutate(undefined);
  };
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Tarjeta titulo="1 · ¿Qué retira?">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-3.5 h-5 w-5 text-grafito-400" aria-hidden />
            <Entrada value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Escriba el nombre o código…" className="pl-10" type="search" aria-label="Buscar insumo" />
          </div>
          {hayEscaner() && <Boton onClick={() => setEscaner(true)} aria-label="Escanear QR"><QrCode className="h-5 w-5" /><span className="hidden sm:inline">Escanear</span></Boton>}
        </div>
        {resultados.length > 0 && (
          <ul className="mt-2 divide-y divide-grafito-100 rounded-xl border border-grafito-200 dark:divide-grafito-800 dark:border-grafito-700">
            {resultados.map((i) => (
              <li key={i.id}><button onClick={() => agregar(i.id)} className="flex min-h-12 w-full items-center justify-between gap-2 px-3 text-left hover:bg-grafito-50 dark:hover:bg-grafito-800">
                <span className="font-medium">{i.nombre}</span><span className="text-sm text-grafito-500">{fNum(disponible(i.id))} {i.unidad}</span>
              </button></li>
            ))}
          </ul>
        )}
      </Tarjeta>

      <Tarjeta titulo="2 · Cantidades">
        {!carro.length ? <Vacio titulo="El carro está vacío" texto="Busque o escanee los insumos que va a retirar." /> : (
          <ul className="space-y-3">
            {plan.map((p) => { const i = inv.insumo(p.ins)!; return (
              <li key={p.ins} className="rounded-xl border border-grafito-200 p-3 dark:border-grafito-700">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="min-w-0 flex-1"><div className="font-semibold">{i.nombre}</div><div className="text-sm text-grafito-500">Disponible: {fNum(disponible(i.id))} {i.unidad}</div></div>
                  <div className="flex items-center gap-1">
                    <Boton aria-label="Menos" onClick={() => setCarro((c) => c.map((x) => (x.ins === p.ins ? { ...x, cant: Math.max(1, x.cant - 1) } : x)))}><Minus className="h-5 w-5" /></Boton>
                    <Entrada type="number" min={1} inputMode="numeric" value={p.cant} aria-label={`Cantidad de ${i.nombre}`} className="w-24 text-center text-lg font-semibold"
                      onChange={(e) => setCarro((c) => c.map((x) => (x.ins === p.ins ? { ...x, cant: Math.max(0, Number(e.target.value)) } : x)))} />
                    <Boton aria-label="Más" onClick={() => setCarro((c) => c.map((x) => (x.ins === p.ins ? { ...x, cant: x.cant + 1 } : x)))}><Plus className="h-5 w-5" /></Boton>
                    <Boton variante="fantasma" aria-label={`Quitar ${i.nombre}`} onClick={() => setCarro((c) => c.filter((x) => x.ins !== p.ins))}><Trash2 className="h-5 w-5" /></Boton>
                  </div>
                </div>
                {p.error ? <p className="mt-2 text-sm font-medium text-red-700 dark:text-red-300" role="alert">{p.error}</p> : (
                  <div className="mt-2 space-y-1 text-sm text-grafito-600 dark:text-grafito-300">
                    {p.lotes.map((l) => <div key={l.lote.id}>Lote <strong>{l.lote.lote}</strong> × {fNum(l.cantidad)} · vence <InsigniaVenc venc={l.lote.vencimiento} inv={inv} /></div>)}
                  </div>
                )}
              </li>); })}
          </ul>
        )}
      </Tarjeta>

      <Tarjeta titulo="3 · Destinatario">
        <div className="space-y-4">
          <Campo etiqueta="Servicio o establecimiento que recibe"><SelectorDestino inv={inv} valor={destino} onCambio={setDestino} id="destino" /></Campo>
          <Campo etiqueta="Observación (opcional)"><Entrada value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={200} placeholder="Ej.: reposición de turno noche" /></Campo>
        </div>
      </Tarjeta>
      {(falta || op.error) && <Aviso tono="rojo">{falta ?? op.error?.message}</Aviso>}
      <Boton variante="primario" grande className="w-full" onClick={confirmar} cargando={op.isPending}>Confirmar retiro</Boton>
      <p className="text-center text-sm text-grafito-500">El sistema descuenta primero los lotes que vencen antes (FEFO) y nunca entrega lotes vencidos.</p>
      {escaner && <EscanerQR onLeido={leido} onCerrar={() => setEscaner(false)} />}
    </div>
  );
}
