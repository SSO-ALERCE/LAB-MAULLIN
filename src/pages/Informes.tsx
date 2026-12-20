import { useMemo, useState } from 'react';
import { FileDown, FileSpreadsheet, Undo2 } from 'lucide-react';
import type { Movimiento } from '../api/tipos';
import { TIPOS_DESTINATARIO } from '../api/tipos';
import { Aviso, Boton, Campo, Cargando, Entrada, ErrorCaja, Modal, Pestanas, Selector, Tabla, Tarjeta, Vacio } from '../components/ui';
import { api, type Inventario, useInventario, useOperacion, useSesion } from '../lib/contexto';
import { exportarExcel, exportarPdf } from '../lib/exportar';
import { sumarDias } from '../lib/formato';
import { calcularInforme, celda, type Filtros, INFORMES, type TipoInforme } from '../lib/informes';

/** Filtros de período y destinatario reutilizados en Informes y en Administración → Auditoría. */
export function FiltrosInforme({ inv, f, setF, conDestino = true }: { inv: Inventario; f: Filtros; setF: (f: Filtros) => void; conDestino?: boolean }) {
  const rapido = (dias: number) => setF({ ...f, desde: sumarDias(inv.hoy, -dias + 1), hasta: inv.hoy });
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Campo etiqueta="Desde"><Entrada type="date" value={f.desde} max={f.hasta} onChange={(e) => setF({ ...f, desde: e.target.value })} /></Campo>
      <Campo etiqueta="Hasta"><Entrada type="date" value={f.hasta} min={f.desde} max={inv.hoy} onChange={(e) => setF({ ...f, hasta: e.target.value })} /></Campo>
      <Campo etiqueta="Período rápido">
        <Selector value="" onChange={(e) => e.target.value && rapido(Number(e.target.value))}>
          <option value="">Elegir…</option><option value="7">Últimos 7 días</option><option value="30">Últimos 30 días</option><option value="90">Últimos 3 meses</option><option value="180">Últimos 6 meses</option><option value="365">Último año</option>
        </Selector>
      </Campo>
      {conDestino && (
        <Campo etiqueta="Servicio o establecimiento">
          <Selector value={f.destino} onChange={(e) => setF({ ...f, destino: e.target.value })}>
            <option value="">Todos</option>
            <option value="servicio">Solo servicios internos</option>
            <option value="establecimiento">Solo establecimientos externos</option>
            {(['servicio', 'establecimiento'] as const).map((t) => (
              <optgroup key={t} label={TIPOS_DESTINATARIO[t]}>{inv.destinatarios.filter((d) => d.tipo === t).map((d) => <option key={d.id} value={d.id}>{d.nombre}</option>)}</optgroup>
            ))}
          </Selector>
        </Campo>
      )}
    </div>
  );
}

/** Tabla de un informe + botones de exportación. */
export function VistaInforme({ inv, tipo, f, setF, alRevertir }: { inv: Inventario; tipo: TipoInforme; f: Filtros; setF: (f: Filtros) => void; alRevertir?: (m: Movimiento) => void }) {
  const { perfil } = useSesion();
  const r = useMemo(() => calcularInforme(tipo, inv, f), [tipo, inv, f]);
  const revertidos = useMemo(() => new Set(inv.movimientos.filter((m) => m.tipo === 'reversion').map((m) => m.origen_id)), [inv]);
  const filas = tipo === 'hist' ? r.filas.slice(0, 300) : r.filas;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><h2 className="text-lg font-semibold">{r.titulo}</h2><p className="text-sm text-grafito-500">{r.subtitulo}</p></div>
        <div className="flex gap-2">
          <Boton onClick={() => exportarExcel(r, inv.parametros, perfil!.nombre)} disabled={!r.filas.length}><FileSpreadsheet className="h-5 w-5" />Excel</Boton>
          <Boton onClick={() => exportarPdf(r, inv.parametros, perfil!.nombre)} disabled={!r.filas.length}><FileDown className="h-5 w-5" />PDF</Boton>
        </div>
      </div>
      {r.filas.length ? (
        <Tabla>
          <thead><tr>{r.columnas.map((c) => <th key={c}>{c}</th>)}{alRevertir && <th />}</tr></thead>
          <tbody>
            {filas.map((fila, k) => (
              <tr key={k} className={r.ids ? 'cursor-pointer hover:bg-grafito-50 dark:hover:bg-grafito-800' : ''} onClick={r.ids ? () => setF({ ...f, destino: String(r.ids![k]) }) : undefined}>
                {fila.map((c, j) => <td key={j} className={typeof c === 'number' || /^-?\$/.test(String(c)) ? 'text-right tabular-nums' : ''}>{celda(c)}</td>)}
                {alRevertir && r.movs && <td>{r.movs[k].tipo !== 'reversion' && r.movs[k].tipo !== 'saldo_inicial' && !revertidos.has(r.movs[k].id) && <Boton variante="fantasma" onClick={() => alRevertir(r.movs![k])}><Undo2 className="h-4 w-4" />Revertir</Boton>}</td>}
              </tr>
            ))}
          </tbody>
          {r.total && <tfoot><tr>{r.total.map((c, j) => <td key={j} className={j ? 'text-right tabular-nums' : ''}>{celda(c)}</td>)}{alRevertir && <td />}</tr></tfoot>}
        </Tabla>
      ) : <Vacio titulo="Sin datos para este informe" texto="Pruebe con otro período u otro destinatario." />}
      {tipo === 'hist' && r.filas.length > 300 && <p className="text-sm text-grafito-500">Se muestran los 300 más recientes; la exportación incluye los {r.filas.length}.</p>}
      {r.ids && <p className="text-sm text-grafito-500">Toque un destinatario para ver el detalle por insumo.</p>}
    </div>
  );
}

export default function Informes() {
  const { puede } = useSesion();
  const { inv, isLoading, error, refetch } = useInventario();
  const [tipo, setTipo] = useState<TipoInforme>('dest');
  const [f, setF] = useState<Filtros | null>(null);
  const [revertir, setRevertir] = useState<Movimiento | null>(null);
  if (isLoading) return <Cargando />;
  if (error || !inv) return <ErrorCaja error={error} reintentar={refetch} />;
  const filtros = f ?? { desde: sumarDias(inv.hoy, -29), hasta: inv.hoy, destino: '' };
  const sinPeriodo = tipo === 'valor' || tipo === 'venc' || tipo === 'critico';
  return (
    <div className="space-y-4">
      <Pestanas valor={tipo} opciones={INFORMES} onCambio={setTipo} />
      {!sinPeriodo && <Tarjeta><FiltrosInforme inv={inv} f={filtros} setF={setF} conDestino={tipo !== 'usuario'} /></Tarjeta>}
      <Tarjeta><VistaInforme inv={inv} tipo={tipo} f={filtros} setF={setF} alRevertir={tipo === 'hist' && puede('admin') ? setRevertir : undefined} /></Tarjeta>
      {revertir && <ModalRevertir mov={revertir} onCerrar={() => setRevertir(null)} />}
    </div>
  );
}

function ModalRevertir({ mov, onCerrar }: { mov: Movimiento; onCerrar: () => void }) {
  const [motivo, setMotivo] = useState('');
  const op = useOperacion(() => api().revertir(mov.id, motivo), { ok: 'Movimiento revertido', despues: onCerrar });
  return (
    <Modal titulo={`Revertir movimiento #${mov.id}`} onCerrar={onCerrar}
      pie={<><Boton onClick={onCerrar}>Cancelar</Boton><Boton variante="peligro" cargando={op.isPending} onClick={() => op.mutate(undefined)}>Revertir</Boton></>}>
      <p>Se registrará un movimiento inverso de <strong>{-mov.cantidad}</strong>. El movimiento original no se borra y la reversión queda en la auditoría.</p>
      <Campo etiqueta="Motivo"><Entrada value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej.: cantidad mal digitada" /></Campo>
      {op.error && <Aviso tono="rojo">{op.error.message}</Aviso>}
    </Modal>
  );
}
