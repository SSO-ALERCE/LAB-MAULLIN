import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowDownToLine, ArrowUpFromLine, Boxes, ClipboardCheck, FileBarChart, FlaskConical, History, Home, KeyRound, LogOut,
  Menu, Moon, QrCode, Settings, ShoppingCart, Sun, User,
} from 'lucide-react';
import type { Permiso } from '../api/tipos';
import { MODO_DEMO, useInactividad, useInventario, useSesion } from '../lib/contexto';
import { cx } from './ui';

type Item = { a: string; t: string; i: typeof Home; p?: Permiso[] };
export const NAV: Item[] = [
  { a: '/', t: 'Inicio', i: Home },
  { a: '/inventario', t: 'Inventario', i: Boxes },
  { a: '/retiro', t: 'Retirar', i: ArrowDownToLine, p: ['retirar'] },
  { a: '/ingreso', t: 'Ingresar', i: ArrowUpFromLine, p: ['ingresar'] },
  { a: '/movimientos', t: 'Mis movimientos', i: History },
  { a: '/compras', t: 'Compras', i: ShoppingCart, p: ['compras', 'recepcion'] },
  { a: '/toma', t: 'Toma de inventario', i: ClipboardCheck, p: ['toma'] },
  { a: '/informes', t: 'Informes', i: FileBarChart, p: ['informes'] },
  { a: '/etiquetas', t: 'Etiquetas QR', i: QrCode, p: ['etiquetas'] },
  { a: '/admin', t: 'Administración', i: Settings, p: ['admin'] },
];

function useTemaOscuro() {
  const [oscuro, setOscuro] = useState(() => localStorage.getItem('tema') === 'oscuro');
  useEffect(() => {
    document.documentElement.classList.toggle('dark', oscuro);
    localStorage.setItem('tema', oscuro ? 'oscuro' : 'claro');
  }, [oscuro]);
  return [oscuro, setOscuro] as const;
}

export default function Layout() {
  const { perfil, salir, puede } = useSesion();
  const { inv } = useInventario();
  useInactividad(inv?.parametros.inactividad_min ?? 30);
  const [oscuro, setOscuro] = useTemaOscuro();
  const [menu, setMenu] = useState(false);
  const nav = useNavigate();
  const loc = useLocation();
  useEffect(() => setMenu(false), [loc.pathname]);
  const items = NAV.filter((x) => !x.p || puede(...x.p));
  const inferior = items.filter((x) => ['/', '/inventario', '/retiro', '/ingreso'].includes(x.a));

  return (
    <div className="min-h-screen md:flex">
      {/* Menú lateral (escritorio) */}
      <aside className="sticky top-0 hidden h-screen w-64 flex-none flex-col border-r border-grafito-200 bg-white p-4 dark:border-grafito-800 dark:bg-grafito-900 md:flex print:hidden">
        <div className="mb-6 flex items-center gap-3 px-2">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-acento-600 text-white"><FlaskConical className="h-6 w-6" /></span>
          <div className="leading-tight"><div className="font-bold">Laboratorio Clínico</div><div className="text-xs text-grafito-500">Hospital de Maullín</div></div>
        </div>
        <nav className="flex-1 space-y-1" aria-label="Principal">
          {items.map((x) => (
            <NavLink key={x.a} to={x.a} end={x.a === '/'} className={({ isActive }) => cx('flex min-h-11 items-center gap-3 rounded-xl px-3 font-medium', isActive ? 'bg-acento-50 text-acento-700 dark:bg-acento-900 dark:text-acento-100' : 'text-grafito-600 hover:bg-grafito-50 dark:text-grafito-300 dark:hover:bg-grafito-800')}>
              <x.i className="h-5 w-5" aria-hidden />{x.t}
            </NavLink>
          ))}
        </nav>
        {MODO_DEMO && <p className="mt-4 rounded-lg bg-amber-50 p-2 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-100">Modo demostración: los datos quedan solo en este navegador.</p>}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-grafito-200 bg-white/90 px-4 py-3 backdrop-blur dark:border-grafito-800 dark:bg-grafito-900/90 print:hidden">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-acento-600 text-white md:hidden"><FlaskConical className="h-5 w-5" /></span>
          <div className="min-w-0 flex-1 truncate font-semibold">{NAV.find((x) => x.a !== '/' && loc.pathname.startsWith(x.a))?.t ?? (loc.pathname.startsWith('/insumo') ? 'Ficha del insumo' : loc.pathname.startsWith('/comprobante') ? 'Comprobante de retiro' : 'Inicio')}</div>
          <div className="relative">
            <button onClick={() => setMenu(!menu)} aria-expanded={menu} aria-haspopup="menu" className="flex min-h-11 items-center gap-2 rounded-xl border border-grafito-200 px-3 text-sm font-semibold dark:border-grafito-700">
              <User className="h-5 w-5" aria-hidden /><span className="max-w-[9rem] truncate">{perfil?.usuario}</span><Menu className="h-4 w-4 md:hidden" aria-hidden />
            </button>
            {menu && (
              <div role="menu" className="absolute right-0 mt-2 w-72 rounded-2xl border border-grafito-200 bg-white p-2 shadow-xl dark:border-grafito-700 dark:bg-grafito-900">
                <div className="px-3 py-2 text-sm"><div className="font-semibold">{perfil?.nombre}</div><div className="text-grafito-500">{perfil?.cargo}</div></div>
                <div className="md:hidden">
                  {items.filter((x) => !inferior.includes(x)).map((x) => (
                    <NavLink key={x.a} to={x.a} className="flex min-h-11 items-center gap-3 rounded-xl px-3 hover:bg-grafito-50 dark:hover:bg-grafito-800"><x.i className="h-5 w-5" />{x.t}</NavLink>
                  ))}
                </div>
                <button role="menuitem" onClick={() => nav('/cambiar-clave')} className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 hover:bg-grafito-50 dark:hover:bg-grafito-800"><KeyRound className="h-5 w-5" />Cambiar mi contraseña</button>
                <button role="menuitem" onClick={() => setOscuro(!oscuro)} className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 hover:bg-grafito-50 dark:hover:bg-grafito-800">{oscuro ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}{oscuro ? 'Modo claro' : 'Modo oscuro'}</button>
                <button role="menuitem" onClick={() => salir()} className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-red-700 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-950"><LogOut className="h-5 w-5" />Cerrar sesión</button>
              </div>
            )}
          </div>
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 p-4 pb-28 md:p-6 md:pb-10">
          <Outlet />
        </main>
      </div>

      {/* Barra inferior (celular) */}
      <nav aria-label="Accesos rápidos" className="fixed inset-x-0 bottom-0 z-30 grid border-t border-grafito-200 bg-white pb-[env(safe-area-inset-bottom)] dark:border-grafito-800 dark:bg-grafito-900 md:hidden print:hidden" style={{ gridTemplateColumns: `repeat(${inferior.length}, 1fr)` }}>
        {inferior.map((x) => (
          <NavLink key={x.a} to={x.a} end={x.a === '/'} className={({ isActive }) => cx('flex min-h-16 flex-col items-center justify-center gap-1 text-xs font-semibold', isActive ? 'text-acento-700 dark:text-acento-200' : 'text-grafito-500')}>
            <x.i className="h-6 w-6" aria-hidden />{x.t}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
