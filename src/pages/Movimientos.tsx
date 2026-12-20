import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Undo2 } from 'lucide-react';
import type { Movimiento } from '../api/tipos';
import { TablaMovimientos } from '../components/comunes';
import { Aviso, Boton, Campo, Cargando, Entrada, ErrorCaja, Modal, Tarjeta, Vacio } from '../components/ui';
import { api, useInventario, useOperacion, useSesion } from '../lib/contexto';
import { diaDe, fNum, sumarDias } from '../lib/formato';

export default function Movimientos() {
  const { perfil, puede } = useSesion();
  const { inv, isLoading, error, refetch } = useInventario();
  const [dias, setDias] = useState(30);
  const [devolver, setDevolver] = useState<Movimiento | null>(null);
  const movs = useMemo(() => {
    if (!inv) return [];
    const desde = sumarDias(inv.hoy, -dias);
    return inv.movimientos.filter((m) => m.usuario_id === perfil?.id && diaDe(m.creado_en) >= desde).reverse();
  }, [inv, dias, perfil]);
  if (isLoading) return <Cargando />;
  if (error || !inv) return <ErrorCaja error={error} reintentar={refetch} />;
  const devuelto = (m: Movimiento) => inv.movimientos.filter((x) => x.origen_id === m.id && x.tipo === 'devolucion').reduce((s, x) => s + x.cantidad, 0);
  const revertido = (m: Movimiento) => inv.movimientos.some((x) => x.origen_id === m.id && x.tipo === 'reversion');
  return (
    <div className="space-y-4">
      <Tarjeta titulo="Mis movimientos" acciones={
        <select className="min-h-11 rounded-xl border border-grafito-300 bg-white px-3 dark:border-grafito-700 dark:bg-grafito-900" value={dias} onChange={(e) => setDias(Number(e.target.value))} aria-label="Período">
          <option value={7}>Últimos 7 días</option><option value={30}>Últimos 30 días</option><option value={90}>Últimos 90 días</option><option value={3650}>Todo</option>
        </select>}>
        <p className="mb-3 text-sm text-grafito-500">Si retiró de más, use «Devolver» para reingresar lo que no usó. Los movimientos no se borran: cada corrección queda registrada.{puede('admin') && ' Para revertir cualquier movimiento, use Informes → Historial.'}</p>
        {movs.length ? (
          <TablaMovimientos inv={inv} movs={movs} acciones={(m) => (m.tipo === 'retiro' && !revertido(m) && -m.cantidad - devuelto(m) > 0 ? (
            <div className="flex gap-1">
              <Boton variante="fantasma" onClick={() => setDevolver(m)}><Undo2 className="h-4 w-4" />Devolver</Boton>
              {m.comprobante && <Link to={`/comprobante/${m.comprobante}`}><Boton variante="fantasma">Comprobante</Boton></Link>}
            </div>
          ) : null)} />
        ) : <Vacio titulo="Sin movimientos en este período" accion={puede('retirar') && <Link to="/retiro"><Boton variante="primario">Registrar un retiro</Boton></Link>} />}
      </Tarjeta>
      {devolver && <ModalDevolucion mov={devolver} max={-devolver.cantidad - devuelto(devolver)} onCerrar={() => setDevolver(null)} />}
    </div>
  );
}

function ModalDevolucion({ mov, max, onCerrar }: { mov: Movimiento; max: number; onCerrar: () => void }) {
  const [cant, setCant] = useState(String(max));
  const [motivo, setMotivo] = useState('');
  const op = useOperacion(() => api().devolucion(mov.id, Number(cant), motivo), { ok: 'Devolución registrada', despues: onCerrar });
  return (
    <Modal titulo="Devolver material no usado" onCerrar={onCerrar}
      pie={<><Boton onClick={onCerrar}>Cancelar</Boton><Boton variante="primario" cargando={op.isPending} onClick={() => op.mutate(undefined)}>Registrar devolución</Boton></>}>
      <p>Puede devolver hasta <strong>{fNum(max)}</strong>. El material vuelve al mismo lote.</p>
      <Campo etiqueta="Cantidad a devolver"><Entrada type="number" min={1} max={max} inputMode="decimal" value={cant} onChange={(e) => setCant(e.target.value)} /></Campo>
      <Campo etiqueta="Motivo"><Entrada value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej.: sobró material del turno" /></Campo>
      {op.error && <Aviso tono="rojo">{op.error.message}</Aviso>}
    </Modal>
  );
}
