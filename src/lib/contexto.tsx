// Sesión, datos compartidos y avisos ("toasts").
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Api, Datos, Perfil, Permiso } from '../api/tipos';
import { hoy } from './formato';
import { stockPorInsumo, stockPorLote } from './stock';

export const MODO_DEMO = import.meta.env.VITE_MODO === 'mock';
let _api: Api | null = null;
let _errorConfig: Error | null = null;
// Import dinámico: en la versión publicada (Supabase) el modo demostración y sus datos de ejemplo NO se incluyen.
try { _api = import.meta.env.VITE_MODO === 'mock' ? (await import('../api/mock')).crearApiMock() : (await import('../api/supabase')).crearApiSupabase(); } catch (e) { _errorConfig = e as Error; }
export const api = () => { if (!_api) throw _errorConfig; return _api; };
export const errorConfiguracion = _errorConfig;

// ---------- Avisos ----------
type Aviso = { id: number; texto: string; tono: 'ok' | 'error' };
const AvisoCtx = createContext<(texto: string, tono?: Aviso['tono']) => void>(() => {});
export const useAviso = () => useContext(AvisoCtx);
export function AvisosProvider({ children }: { children: ReactNode }) {
  const [lista, setLista] = useState<Aviso[]>([]);
  const avisar = useCallback((texto: string, tono: Aviso['tono'] = 'ok') => {
    const id = Date.now() + Math.random();
    setLista((l) => [...l, { id, texto, tono }]);
    setTimeout(() => setLista((l) => l.filter((x) => x.id !== id)), 4000);
  }, []);
  return (
    <AvisoCtx.Provider value={avisar}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-24 z-[60] flex flex-col items-center gap-2 px-4 md:bottom-6 print:hidden" aria-live="polite">
        {lista.map((a) => (
          <div key={a.id} className={`rounded-xl px-4 py-3 text-sm font-semibold text-white shadow-lg ${a.tono === 'ok' ? 'bg-grafito-800' : 'bg-red-700'}`}>{a.texto}</div>
        ))}
      </div>
    </AvisoCtx.Provider>
  );
}

// ---------- Sesión ----------
interface Sesion {
  perfil: Perfil | null;
  cargando: boolean;
  entrar: (usuario: string, clave: string) => Promise<Perfil>;
  salir: (motivo?: string) => Promise<void>;
  refrescar: () => Promise<void>;
  puede: (...p: Permiso[]) => boolean;
  motivoSalida: string | null;
}
const SesionCtx = createContext<Sesion | null>(null);
export const useSesion = () => useContext(SesionCtx)!;

export function SesionProvider({ children }: { children: ReactNode }) {
  const [perfil, setPerfil] = useState<Perfil | null>(null);
  const [cargando, setCargando] = useState(true);
  const [motivoSalida, setMotivo] = useState<string | null>(null);
  const qc = useQueryClient();

  useEffect(() => {
    if (!_api) { setCargando(false); return; }
    _api.sesion().then(setPerfil).catch(() => setPerfil(null)).finally(() => setCargando(false));
  }, []);

  const salir = useCallback(async (motivo?: string) => {
    await _api?.logout();
    qc.clear();
    setPerfil(null);
    setMotivo(motivo ?? null);
  }, [qc]);

  const valor = useMemo<Sesion>(() => ({
    perfil, cargando, motivoSalida, salir,
    entrar: async (u, c) => { const p = await api().login(u, c); setMotivo(null); setPerfil(p); return p; },
    refrescar: async () => setPerfil(await api().sesion()),
    puede: (...ps) => !!perfil && ps.some((p) => perfil.permisos.includes(p)),
  }), [perfil, cargando, motivoSalida, salir]);

  return <SesionCtx.Provider value={valor}>{children}</SesionCtx.Provider>;
}

/** Cierra la sesión tras N minutos sin actividad (parámetro configurable por el Administrador). */
export function useInactividad(minutos: number) {
  const { perfil, salir } = useSesion();
  const t = useRef<number>();
  useEffect(() => {
    if (!perfil) return;
    const reiniciar = () => {
      window.clearTimeout(t.current);
      t.current = window.setTimeout(() => salir(`Su sesión se cerró tras ${minutos} minutos sin actividad.`), minutos * 60_000);
    };
    const eventos = ['pointerdown', 'keydown', 'scroll', 'touchstart'];
    eventos.forEach((e) => window.addEventListener(e, reiniciar, { passive: true }));
    reiniciar();
    return () => { window.clearTimeout(t.current); eventos.forEach((e) => window.removeEventListener(e, reiniciar)); };
  }, [perfil, minutos, salir]);
}

// ---------- Datos ----------
export interface Inventario extends Datos {
  hoy: string;
  sLote: Map<string, number>;
  sIns: Map<string, number>;
  insumo: (id: string) => Datos['insumos'][number] | undefined;
  lote: (id: string) => Datos['lotes'][number] | undefined;
  perfilDe: (id: string | null) => Perfil | undefined;
  destino: (id: number | null) => Datos['destinatarios'][number] | undefined;
  categoria: (id: number | null) => string;
}

export function useInventario() {
  const { perfil } = useSesion();
  const q = useQuery({ queryKey: ['datos'], queryFn: () => api().cargar(), enabled: !!perfil, staleTime: 30_000, refetchOnWindowFocus: true });
  const inv = useMemo<Inventario | undefined>(() => {
    const d = q.data;
    if (!d) return undefined;
    const sLote = stockPorLote(d.movimientos);
    const mIns = new Map(d.insumos.map((x) => [x.id, x]));
    const mLote = new Map(d.lotes.map((x) => [x.id, x]));
    const mPer = new Map(d.perfiles.map((x) => [x.id, x]));
    const mDest = new Map(d.destinatarios.map((x) => [x.id, x]));
    const mCat = new Map(d.categorias.map((x) => [x.id, x.nombre]));
    return {
      ...d, hoy: hoy(), sLote, sIns: stockPorInsumo(d.lotes, sLote),
      insumo: (id) => mIns.get(id), lote: (id) => mLote.get(id), perfilDe: (id) => (id ? mPer.get(id) : undefined),
      destino: (id) => (id === null ? undefined : mDest.get(id)), categoria: (id) => (id === null ? 'Sin categoría' : mCat.get(id) ?? 'Sin categoría'),
    };
  }, [q.data]);
  return { ...q, inv };
}

/** Ejecuta una operación de escritura, muestra el resultado y recarga los datos. */
export function useOperacion<A, R>(fn: (a: A) => Promise<R>, opciones: { ok?: string | ((r: R) => string); despues?: (r: R) => void } = {}) {
  const qc = useQueryClient();
  const avisar = useAviso();
  return useMutation({
    mutationFn: fn,
    onSuccess: async (r) => {
      await qc.invalidateQueries({ queryKey: ['datos'] });
      if (opciones.ok) avisar(typeof opciones.ok === 'function' ? opciones.ok(r) : opciones.ok);
      opciones.despues?.(r);
    },
  });
}
