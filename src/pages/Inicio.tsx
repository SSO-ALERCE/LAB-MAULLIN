import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowDownToLine, ArrowUpFromLine, CalendarClock, PackageX, ShoppingCart } from 'lucide-react';
import { TablaMovimientos } from '../components/comunes';
import { Boton, Cargando, ErrorCaja, Tarjeta, Vacio } from '../components/ui';
import { useInventario, useSesion } from '../lib/contexto';
import { estadoVencimiento, sugerenciasCompra } from '../lib/stock';

export default function Inicio() {
  const { perfil, puede } = useSesion();
  const { inv, isLoading, error, refetch } = useInventario();
  const r = useMemo(() => {
    if (!inv) return null;
    const activos = inv.insumos.filter((i) => i.activo);
    const conLotes = new Set(inv.lotes.map((l) => l.insumo_id));
    // Sin stock: los que tuvieron existencias o tienen mínimo (no los del catálogo que nunca se han comprado).
    const sinStock = activos.filter((i) => (inv.sIns.get(i.id) ?? 0) <= 0 && (conLotes.has(i.id) || i.stock_minimo > 0)).length;
    const bajo = activos.filter((i) => { const s = inv.sIns.get(i.id) ?? 0; return s > 0 && s < i.stock_minimo; }).length;
    const lotesConStock = inv.lotes.filter((l) => (inv.sLote.get(l.id) ?? 0) > 0);
    const venc = lotesConStock.filter((l) => estadoVencimiento(l.vencimiento, inv.hoy, inv.parametros.dias_por_vencer) === 'vencido').length;
    const porVencer = lotesConStock.filter((l) => estadoVencimiento(l.vencimiento, inv.hoy, inv.parametros.dias_por_vencer) === 'por_vencer').length;
    const mios = inv.movimientos.filter((m) => m.usuario_id === perfil?.id).slice(-5).reverse();
    return { sinStock, bajo, venc, porVencer, sugerencias: sugerenciasCompra(inv, inv.hoy).length, mios };
  }, [inv, perfil]);

  if (isLoading) return <Cargando />;
  if (error || !inv || !r) return <ErrorCaja error={error} reintentar={refetch} />;
  const tarjetas = [
    { t: 'Sin stock', n: r.sinStock, i: PackageX, c: 'text-red-700 dark:text-red-300', a: '/inventario?estado=rojo' },
    { t: 'Lotes vencidos con stock', n: r.venc, i: AlertTriangle, c: 'text-red-700 dark:text-red-300', a: '/inventario?estado=rojo' },
    { t: `Lotes por vencer (${inv.parametros.dias_por_vencer} días)`, n: r.porVencer, i: CalendarClock, c: 'text-amber-700 dark:text-amber-300', a: '/inventario?estado=ambar' },
    { t: 'Bajo el stock mínimo', n: r.bajo, i: AlertTriangle, c: 'text-amber-700 dark:text-amber-300', a: '/inventario?estado=ambar' },
  ];
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">Hola, {perfil?.nombre.split(' ')[0]}</h1>
        <p className="text-grafito-500">{inv.parametros.unidad} · {inv.parametros.establecimiento}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {puede('retirar') && <Link to="/retiro"><Boton variante="primario" grande className="w-full !min-h-20 text-xl"><ArrowDownToLine className="h-7 w-7" />Retirar material</Boton></Link>}
        {puede('ingresar') && <Link to="/ingreso"><Boton grande className="w-full !min-h-20 text-xl"><ArrowUpFromLine className="h-7 w-7" />Ingresar insumos</Boton></Link>}
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tarjetas.map((t) => (
          <Link key={t.t} to={t.a} className="rounded-2xl border border-grafito-200 bg-white p-4 hover:border-acento-300 dark:border-grafito-800 dark:bg-grafito-900">
            <t.i className={`h-6 w-6 ${t.n ? t.c : 'text-emerald-600'}`} aria-hidden />
            <div className={`mt-2 text-3xl font-bold tabular-nums ${t.n ? t.c : ''}`}>{t.n}</div>
            <div className="text-sm text-grafito-600 dark:text-grafito-300">{t.t}</div>
          </Link>
        ))}
      </div>
      {puede('compras') && r.sugerencias > 0 && (
        <Tarjeta titulo={<span className="flex items-center gap-2"><ShoppingCart className="h-5 w-5 text-amber-600" />Compras sugeridas</span>}
          acciones={<Link to="/compras"><Boton>Ver sugerencias</Boton></Link>}>
          <p>{r.sugerencias} insumos están sin stock, bajo el mínimo o no alcanzan para {inv.parametros.meses_cobertura} meses de consumo.</p>
        </Tarjeta>
      )}
      <Tarjeta titulo="Mis últimos movimientos" acciones={<Link to="/movimientos"><Boton variante="fantasma">Ver todos</Boton></Link>}>
        {r.mios.length ? <TablaMovimientos inv={inv} movs={r.mios} /> : <Vacio titulo="Aún no registra movimientos" texto="Sus retiros e ingresos aparecerán aquí." />}
      </Tarjeta>
    </div>
  );
}
