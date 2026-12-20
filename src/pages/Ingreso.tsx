import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Plus } from 'lucide-react';
import { EditorInsumo } from '../components/comunes';
import { Aviso, Boton, Campo, Cargando, Entrada, ErrorCaja, Selector, Tarjeta } from '../components/ui';
import { api, useInventario, useOperacion, useSesion } from '../lib/contexto';
import { fFecha, fNum } from '../lib/formato';

const esquema = z.object({
  insumo_id: z.string().min(1, 'Seleccione el insumo.'),
  lote: z.string().trim().min(1, 'Ingrese el N° de lote.'),
  vencimiento: z.string(),
  cantidad: z.string().refine((v) => Number(v) > 0, 'La cantidad debe ser mayor que cero.'),
  proveedor: z.string(),
  oc_codigo: z.string(),
  motivo: z.string(),
});
type Form = z.infer<typeof esquema>;

export default function Ingreso() {
  const { puede } = useSesion();
  const { inv, isLoading, error, refetch } = useInventario();
  const [params] = useSearchParams();
  const [nuevo, setNuevo] = useState(false);
  const { register, handleSubmit, watch, setValue, reset, setError, formState: { errors } } = useForm<Form>({
    resolver: zodResolver(esquema),
    defaultValues: { insumo_id: params.get('ins') ?? '', lote: '', vencimiento: '', cantidad: '', proveedor: '', oc_codigo: '', motivo: '' },
  });
  const op = useOperacion((f: Form) => api().ingreso({ ...f, lote: f.lote.toUpperCase(), cantidad: Number(f.cantidad), vencimiento: f.vencimiento || null }), {
    ok: 'Ingreso registrado', despues: () => reset({ insumo_id: '', lote: '', vencimiento: '', cantidad: '', proveedor: '', oc_codigo: '', motivo: '' }),
  });
  if (isLoading) return <Cargando />;
  if (error || !inv) return <ErrorCaja error={error} reintentar={refetch} />;
  const insId = watch('insumo_id'), lote = watch('lote').trim().toUpperCase();
  const ins = inv.insumo(insId);
  const lotesIns = inv.lotes.filter((l) => l.insumo_id === insId);
  const existente = lotesIns.find((l) => l.lote === lote);
  const pendientes = inv.ocs.filter((o) => o.estado === 'emitida' || o.estado === 'parcial');
  const enviar = handleSubmit((f) => {
    if (!existente && !f.vencimiento) return setError('vencimiento', { message: 'El lote es nuevo: indique su vencimiento.' });
    op.mutate(f);
  });
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      {pendientes.length > 0 && puede('recepcion') && (
        <Aviso tono="ambar">Hay {pendientes.length} órdenes de compra por recibir. Si este material llegó por una OC, regístrelo en <Link className="font-semibold underline" to="/compras">Compras → Recepción conforme</Link> para dejar la OC y los precios al día.</Aviso>
      )}
      <Tarjeta titulo="Ingreso de insumos" acciones={puede('admin') && <Boton onClick={() => setNuevo(true)}><Plus className="h-5 w-5" />Nuevo insumo</Boton>}>
        <form onSubmit={enviar} className="space-y-4" noValidate>
          <Campo etiqueta="Insumo" error={errors.insumo_id?.message}>
            <Selector {...register('insumo_id')}>
              <option value="">Seleccione…</option>
              {inv.insumos.filter((i) => i.activo).sort((a, b) => a.nombre.localeCompare(b.nombre)).map((i) => <option key={i.id} value={i.id}>{i.nombre}</option>)}
            </Selector>
          </Campo>
          <div className="grid gap-4 sm:grid-cols-2">
            <Campo etiqueta="N° de lote" error={errors.lote?.message} ayuda={existente ? `Lote existente · vence ${fFecha(existente.vencimiento)} · stock ${fNum(inv.sLote.get(existente.id) ?? 0)}` : lote ? 'Lote nuevo' : undefined}>
              <Entrada {...register('lote')} list="lotes-ins" autoCapitalize="characters" onBlur={(e) => { const l = lotesIns.find((x) => x.lote === e.target.value.trim().toUpperCase()); if (l?.vencimiento) setValue('vencimiento', l.vencimiento); }} />
              <datalist id="lotes-ins">{lotesIns.map((l) => <option key={l.id} value={l.lote}>vence {fFecha(l.vencimiento)}</option>)}</datalist>
            </Campo>
            <Campo etiqueta="Vencimiento" error={errors.vencimiento?.message}><Entrada type="date" min={inv.hoy} {...register('vencimiento')} disabled={!!existente?.vencimiento} /></Campo>
            <Campo etiqueta={`Cantidad${ins ? ` (${ins.unidad})` : ''}`} error={errors.cantidad?.message}><Entrada type="number" min={1} inputMode="decimal" {...register('cantidad')} /></Campo>
            <Campo etiqueta="Proveedor (opcional)">
              <Entrada {...register('proveedor')} list="proveedores" />
              <datalist id="proveedores">{[...new Set(inv.ocs.map((o) => o.proveedor))].sort().map((p) => <option key={p} value={p} />)}</datalist>
            </Campo>
            <Campo etiqueta="N° OC Mercado Público (opcional)">
              <Entrada {...register('oc_codigo')} list="ocs" autoCapitalize="characters" placeholder="1666-000-AG26" onBlur={(e) => { const o = inv.ocs.find((x) => x.codigo_mp === e.target.value.trim().toUpperCase()); if (o && !watch('proveedor')) setValue('proveedor', o.proveedor); }} />
              <datalist id="ocs">{inv.ocs.filter((o) => o.codigo_mp).slice(0, 100).map((o) => <option key={o.id} value={o.codigo_mp!}>{o.proveedor}</option>)}</datalist>
            </Campo>
            <Campo etiqueta="Observación (opcional)"><Entrada {...register('motivo')} maxLength={200} /></Campo>
          </div>
          {op.error && <Aviso tono="rojo">{op.error.message}</Aviso>}
          <Boton variante="primario" grande type="submit" className="w-full" cargando={op.isPending}>Registrar ingreso</Boton>
        </form>
      </Tarjeta>
      {nuevo && <EditorInsumo inv={inv} onCerrar={() => setNuevo(false)} onGuardado={(id) => setValue('insumo_id', id)} />}
    </div>
  );
}
