import { Link, useParams } from 'react-router-dom';
import { CheckCircle2, FileDown, Printer } from 'lucide-react';
import { Boton, Cargando, ErrorCaja, Num, Tabla, Tarjeta, Vacio } from '../components/ui';
import { useInventario, useSesion } from '../lib/contexto';
import { exportarPdf } from '../lib/exportar';
import { fFecha, fFechaHora, fNum } from '../lib/formato';

export default function Comprobante() {
  const { codigo = '' } = useParams();
  const { perfil } = useSesion();
  const { inv, isLoading, error, refetch } = useInventario();
  if (isLoading) return <Cargando />;
  if (error || !inv) return <ErrorCaja error={error} reintentar={refetch} />;
  const movs = inv.movimientos.filter((m) => m.comprobante === codigo && m.tipo === 'retiro');
  if (!movs.length) return <Tarjeta><Vacio titulo="Comprobante no encontrado" accion={<Link to="/"><Boton>Ir al inicio</Boton></Link>} /></Tarjeta>;
  const entrega = inv.perfilDe(movs[0].usuario_id);
  const destino = inv.destino(movs[0].destinatario_id);
  const filas = movs.map((m) => { const l = inv.lote(m.lote_id)!, i = inv.insumo(l.insumo_id)!; return { i, l, c: -m.cantidad }; });
  const pdf = () => exportarPdf({
    titulo: `Comprobante de retiro N° ${codigo}`,
    subtitulo: `${fFechaHora(movs[0].creado_en)} · Destinatario: ${destino?.nombre ?? '—'}${movs[0].motivo ? ' · ' + movs[0].motivo : ''}`,
    columnas: ['Insumo', 'Lote', 'Vence', 'Cantidad'],
    filas: filas.map((f) => [f.i.nombre, f.l.lote, fFecha(f.l.vencimiento), `${fNum(f.c)} ${f.i.unidad}`]),
  }, inv.parametros, perfil!.nombre, {
    nombreArchivo: `comprobante-${codigo}`,
    firmas: [{ rotulo: 'Entrega', nombre: entrega?.nombre ?? '', cargo: entrega?.cargo ?? '' }, { rotulo: 'Recibe conforme', nombre: '', cargo: '' }],
  });
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Tarjeta>
        <div className="space-y-4">
          <div className="text-center">
            <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600 print:hidden" aria-hidden />
            <div className="hidden text-sm print:block">{inv.parametros.establecimiento} · {inv.parametros.unidad}</div>
            <div className="text-sm text-grafito-500">Comprobante de retiro</div>
            <h1 className="text-2xl font-bold">N° {codigo}</h1>
            <p className="text-grafito-600 dark:text-grafito-300">{fFechaHora(movs[0].creado_en)} · Destinatario: <strong>{destino?.nombre}</strong></p>
            {movs[0].motivo && <p className="text-sm text-grafito-500">{movs[0].motivo}</p>}
          </div>
          <Tabla>
            <thead><tr><th>Insumo</th><th>Lote</th><th>Vence</th><th className="!text-right">Cantidad</th></tr></thead>
            <tbody>{filas.map((f) => <tr key={f.l.id}><td>{f.i.nombre}</td><td>{f.l.lote}</td><td>{fFecha(f.l.vencimiento)}</td><Num>{fNum(f.c)} {f.i.unidad}</Num></tr>)}</tbody>
          </Tabla>
          <div className="grid grid-cols-2 gap-6 pt-2">
            {[['Entrega', entrega?.nombre ?? '', entrega?.cargo ?? ''], ['Recibe conforme', '', '']].map(([r, n, c]) => (
              <div key={r} className="space-y-1">
                <div className="text-xs font-bold uppercase tracking-wide text-grafito-500">{r}</div>
                <div className="min-h-7 border-b border-grafito-400 font-semibold">{n}</div>
                <div className="text-xs text-grafito-500">Nombre{c ? ` · ${c}` : ''}</div>
                <div className="min-h-12 border-b border-grafito-400" />
                <div className="text-xs text-grafito-500">Firma</div>
              </div>
            ))}
          </div>
        </div>
      </Tarjeta>
      <div className="flex flex-wrap gap-2 print:hidden">
        <Boton onClick={() => window.print()}><Printer className="h-5 w-5" />Imprimir</Boton>
        <Boton onClick={pdf}><FileDown className="h-5 w-5" />Descargar PDF</Boton>
        <Link to="/retiro" className="flex-1"><Boton variante="primario" className="w-full">Nuevo retiro</Boton></Link>
      </div>
    </div>
  );
}
