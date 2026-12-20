// Piezas reutilizadas en varias pantallas.
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import type { Insumo, Movimiento } from '../api/tipos';
import { TIPOS_DESTINATARIO, TIPOS_MOVIMIENTO } from '../api/tipos';
import { api, type Inventario, useOperacion } from '../lib/contexto';
import { fFecha, fFechaHora, fNum } from '../lib/formato';
import { estadoVencimiento } from '../lib/stock';
import { Aviso, Boton, Campo, Entrada, Insignia, Modal, Num, Selector, Tabla, type Tono } from './ui';

export function InsigniaVenc({ venc, inv }: { venc: string | null; inv: Inventario }) {
  const e = estadoVencimiento(venc, inv.hoy, inv.parametros.dias_por_vencer);
  const t: Record<typeof e, [Tono, string]> = { vencido: ['rojo', 'Vencido'], por_vencer: ['ambar', 'Por vencer'], ok: ['verde', 'Al día'], sin_fecha: ['gris', 'Sin fecha'] };
  return <span className="inline-flex items-center gap-2 whitespace-nowrap">{fFecha(venc)} <Insignia tono={t[e][0]}>{t[e][1]}</Insignia></span>;
}

export const tonoSemaforo = (c: 'rojo' | 'ambar' | 'verde'): Tono => c;

/** Selector de destinatario agrupado por tipo (servicios internos / establecimientos externos). */
export function SelectorDestino({ inv, valor, onCambio, todos, id }: { inv: Inventario; valor: number | ''; onCambio: (v: number | '') => void; todos?: boolean; id?: string }) {
  const lista = inv.destinatarios.filter((d) => todos || d.activo);
  return (
    <Selector id={id} value={valor} onChange={(e) => onCambio(e.target.value ? Number(e.target.value) : '')}>
      <option value="">{todos ? 'Todos los destinatarios' : 'Seleccione el servicio o establecimiento…'}</option>
      {(['servicio', 'establecimiento'] as const).map((t) => (
        <optgroup key={t} label={TIPOS_DESTINATARIO[t]}>
          {lista.filter((d) => d.tipo === t).map((d) => <option key={d.id} value={d.id}>{d.nombre}{d.activo ? '' : ' (inactivo)'}</option>)}
        </optgroup>
      ))}
    </Selector>
  );
}

export function TablaMovimientos({ inv, movs, conInsumo = true, acciones }: { inv: Inventario; movs: Movimiento[]; conInsumo?: boolean; acciones?: (m: Movimiento) => React.ReactNode }) {
  return (
    <Tabla>
      <thead><tr><th>Fecha</th><th>Tipo</th>{conInsumo && <th>Insumo</th>}<th>Lote</th><th className="!text-right">Cantidad</th><th>Destinatario / detalle</th><th>Usuario</th>{acciones && <th />}</tr></thead>
      <tbody>
        {movs.map((m) => {
          const l = inv.lote(m.lote_id), i = l && inv.insumo(l.insumo_id);
          return (
            <tr key={m.id}>
              <td className="whitespace-nowrap">{fFechaHora(m.creado_en)}</td>
              <td><Insignia tono={m.cantidad < 0 ? 'ambar' : 'acento'}>{TIPOS_MOVIMIENTO[m.tipo]}</Insignia></td>
              {conInsumo && <td className="max-w-[16rem] truncate">{i?.nombre}</td>}
              <td>{l?.lote}</td>
              <Num className={m.cantidad < 0 ? 'text-red-700 dark:text-red-300' : 'text-emerald-700 dark:text-emerald-300'}>{m.cantidad > 0 ? '+' : ''}{fNum(m.cantidad)}</Num>
              <td className="max-w-[18rem] truncate text-grafito-600 dark:text-grafito-300">{[inv.destino(m.destinatario_id)?.nombre, m.comprobante, m.proveedor, m.motivo].filter(Boolean).join(' · ')}</td>
              <td>{inv.perfilDe(m.usuario_id)?.nombre ?? (m.tipo === 'saldo_inicial' ? 'Importación' : '—')}</td>
              {acciones && <td>{acciones(m)}</td>}
            </tr>
          );
        })}
      </tbody>
    </Tabla>
  );
}

const esquemaInsumo = z.object({
  nombre: z.string().trim().min(2, 'Ingrese el nombre.'),
  categoria_id: z.string(),
  unidad: z.string().trim().min(1, 'Indique la unidad.'),
  stock_minimo: z.string().refine((v) => v !== '' && Number(v) >= 0, 'No puede ser negativo.'),
  precio_unitario: z.string().refine((v) => v === '' || Number(v) >= 0, 'Precio inválido.'),
  requiere_frio: z.boolean(),
  activo: z.boolean(),
});
type FormInsumo = z.infer<typeof esquemaInsumo>;

/** Crear o editar un insumo del catálogo (solo Administrador). */
export function EditorInsumo({ inv, insumo, onCerrar, onGuardado }: { inv: Inventario; insumo?: Insumo; onCerrar: () => void; onGuardado?: (id: string) => void }) {
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, formState: { errors } } = useForm<FormInsumo>({
    resolver: zodResolver(esquemaInsumo),
    defaultValues: {
      nombre: insumo?.nombre ?? '', categoria_id: insumo?.categoria_id ? String(insumo.categoria_id) : '', unidad: insumo?.unidad ?? 'unid.',
      stock_minimo: String(insumo?.stock_minimo ?? 0), precio_unitario: insumo?.precio_unitario != null ? String(insumo.precio_unitario) : '',
      requiere_frio: insumo?.requiere_frio ?? false, activo: insumo?.activo ?? true,
    },
  });
  const op = useOperacion((f: FormInsumo) => api().guardarInsumo({
    id: insumo?.id, nombre: f.nombre, categoria_id: f.categoria_id ? Number(f.categoria_id) : null, unidad: f.unidad, stock_minimo: Number(f.stock_minimo),
    precio_unitario: f.precio_unitario === '' ? null : Number(f.precio_unitario), requiere_frio: f.requiere_frio, activo: f.activo,
  }), { ok: insumo ? 'Insumo actualizado' : 'Insumo creado', despues: (id) => { onGuardado?.(id); onCerrar(); } });
  const enviar = handleSubmit((f) => { setError(null); op.mutate(f, { onError: (e) => setError(e.message) }); });
  const unidades = [...new Set(['unid.', 'caja', 'frasco', 'paquete', 'bolsa', ...inv.insumos.map((i) => i.unidad)])];
  return (
    <Modal titulo={insumo ? 'Editar insumo' : 'Nuevo insumo'} onCerrar={onCerrar}
      pie={<><Boton onClick={onCerrar}>Cancelar</Boton><Boton variante="primario" onClick={enviar} cargando={op.isPending}>Guardar</Boton></>}>
      <Campo etiqueta="Nombre" ayuda="Mayúsculas, como en el catálogo. Ej.: TUBO LILA 2 ML (EDTA)" error={errors.nombre?.message}><Entrada {...register('nombre')} autoCapitalize="characters" /></Campo>
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo etiqueta="Categoría"><Selector {...register('categoria_id')}><option value="">Sin categoría</option>{inv.categorias.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</Selector></Campo>
        <Campo etiqueta="Unidad de conteo" error={errors.unidad?.message}><Entrada {...register('unidad')} list="unidades" /><datalist id="unidades">{unidades.map((u) => <option key={u} value={u} />)}</datalist></Campo>
        <Campo etiqueta="Stock mínimo" ayuda="Bajo esta cantidad se sugiere comprar" error={errors.stock_minimo?.message}><Entrada type="number" min={0} inputMode="decimal" {...register('stock_minimo')} /></Campo>
        <Campo etiqueta="Precio unitario neto ($)" ayuda="Se actualiza con cada recepción conforme" error={errors.precio_unitario?.message}><Entrada type="number" min={0} inputMode="decimal" {...register('precio_unitario')} /></Campo>
      </div>
      <label className="flex min-h-11 items-center gap-3"><input type="checkbox" className="h-5 w-5 accent-acento-600" {...register('requiere_frio')} />Requiere refrigeración</label>
      {insumo && <label className="flex min-h-11 items-center gap-3"><input type="checkbox" className="h-5 w-5 accent-acento-600" {...register('activo')} />Activo (desmarque para ocultarlo sin perder su historial)</label>}
      {error && <Aviso tono="rojo">{error}</Aviso>}
    </Modal>
  );
}
