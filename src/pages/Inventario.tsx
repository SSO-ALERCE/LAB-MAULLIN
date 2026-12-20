import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Search, Snowflake } from 'lucide-react';
import { Cargando, Entrada, ErrorCaja, Insignia, Selector, Tarjeta, Vacio } from '../components/ui';
import { useInventario } from '../lib/contexto';
import { fFecha, fNum, normalizar } from '../lib/formato';
import { semaforo } from '../lib/stock';

export default function Inventario() {
  const { inv, isLoading, error, refetch } = useInventario();
  const [params, setParams] = useSearchParams();
  const [texto, setTexto] = useState('');
  const cat = params.get('cat') ?? '', estado = params.get('estado') ?? '';
  const filas = useMemo(() => {
    if (!inv) return [];
    const t = normalizar(texto);
    return inv.insumos
      .filter((i) => i.activo && (!cat || String(i.categoria_id) === cat))
      .filter((i) => !t || normalizar(`${i.nombre} ${i.codigo} ${i.nombre_excel ?? ''}`).includes(t))
      .map((i) => ({ i, s: semaforo(i, inv.lotes, inv.sLote, inv.hoy, inv.parametros.dias_por_vencer) }))
      .filter((x) => !estado || x.s.color === estado)
      .sort((a, b) => a.i.nombre.localeCompare(b.i.nombre));
  }, [inv, texto, cat, estado]);
  const poner = (k: string, v: string) => { const p = new URLSearchParams(params); if (v) p.set(k, v); else p.delete(k); setParams(p, { replace: true }); };

  if (isLoading) return <Cargando />;
  if (error || !inv) return <ErrorCaja error={error} reintentar={refetch} />;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-[1fr_220px_200px]">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-3.5 h-5 w-5 text-grafito-400" aria-hidden />
          <Entrada value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Buscar por nombre o código…" className="pl-10" aria-label="Buscar insumo" type="search" />
        </div>
        <Selector value={cat} onChange={(e) => poner('cat', e.target.value)} aria-label="Categoría">
          <option value="">Todas las categorías</option>
          {inv.categorias.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
        </Selector>
        <Selector value={estado} onChange={(e) => poner('estado', e.target.value)} aria-label="Estado">
          <option value="">Todos los estados</option><option value="rojo">Sin stock o vencido</option><option value="ambar">Por vencer o bajo mínimo</option><option value="verde">Al día</option>
        </Selector>
      </div>
      <p className="text-sm text-grafito-500">{filas.length} insumos</p>
      {filas.length ? (
        <Tarjeta className="!p-0">
          <ul className="divide-y divide-grafito-100 dark:divide-grafito-800">
            {filas.map(({ i, s }) => (
              <li key={i.id}>
                <Link to={`/insumo/${i.id}`} className="flex min-h-16 items-center gap-3 px-4 py-3 hover:bg-grafito-50 dark:hover:bg-grafito-800">
                  <span className={`h-3 w-3 flex-none rounded-full ${s.color === 'rojo' ? 'bg-red-600' : s.color === 'ambar' ? 'bg-amber-500' : 'bg-emerald-600'}`} aria-hidden />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold">{i.nombre} {i.requiere_frio && <Snowflake className="inline h-4 w-4 text-acento-600" aria-label="Requiere frío" />}</div>
                    <div className="text-sm text-grafito-500">{inv.categoria(i.categoria_id)} · {i.codigo}{s.proximo ? ` · próximo venc. ${fFecha(s.proximo)}` : ''}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-lg font-bold tabular-nums">{fNum(s.stock)} <span className="text-sm font-normal text-grafito-500">{i.unidad}</span></div>
                    <Insignia tono={s.color}>{s.texto}</Insignia>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </Tarjeta>
      ) : <Tarjeta><Vacio titulo="No hay insumos con esos filtros" texto="Pruebe con otra búsqueda o quite los filtros." /></Tarjeta>}
    </div>
  );
}
