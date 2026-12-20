// Componentes visuales básicos: botones grandes, tarjetas, estados vacío / cargando / error.
import { type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes, forwardRef, useEffect, useRef } from 'react';
import { AlertTriangle, Inbox, Loader2, X } from 'lucide-react';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

type Variante = 'primario' | 'secundario' | 'peligro' | 'fantasma';
export function Boton({ variante = 'secundario', grande, cargando, className, children, ...p }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variante?: Variante; grande?: boolean; cargando?: boolean }) {
  const v: Record<Variante, string> = {
    primario: 'bg-acento-600 text-white hover:bg-acento-700 border-transparent',
    secundario: 'bg-white text-grafito-800 border-grafito-200 hover:bg-grafito-50 dark:bg-grafito-800 dark:text-grafito-100 dark:border-grafito-700 dark:hover:bg-grafito-700',
    peligro: 'bg-red-700 text-white hover:bg-red-800 border-transparent',
    fantasma: 'bg-transparent border-transparent text-grafito-700 hover:bg-grafito-100 dark:text-grafito-200 dark:hover:bg-grafito-800',
  };
  return (
    <button
      {...p}
      disabled={p.disabled || cargando}
      className={cx('inline-flex items-center justify-center gap-2 rounded-xl border font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acento-500 disabled:cursor-not-allowed disabled:opacity-50',
        grande ? 'min-h-14 px-6 text-lg' : 'min-h-11 px-4 text-[15px]', v[variante], className)}
    >
      {cargando && <Loader2 className="h-5 w-5 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

export const Tarjeta = ({ titulo, acciones, children, className }: { titulo?: ReactNode; acciones?: ReactNode; children: ReactNode; className?: string }) => (
  <section className={cx('rounded-2xl border border-grafito-200 bg-white p-4 shadow-sm dark:border-grafito-800 dark:bg-grafito-900 sm:p-5', className)}>
    {(titulo || acciones) && (
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        {titulo && <h2 className="text-lg font-semibold">{titulo}</h2>}
        {acciones && <div className="flex flex-wrap gap-2">{acciones}</div>}
      </div>
    )}
    {children}
  </section>
);

export const Vacio = ({ titulo, texto, accion }: { titulo: string; texto?: ReactNode; accion?: ReactNode }) => (
  <div className="flex flex-col items-center gap-2 px-4 py-10 text-center text-grafito-500 dark:text-grafito-400">
    <Inbox className="h-10 w-10" aria-hidden />
    <strong className="text-grafito-800 dark:text-grafito-100">{titulo}</strong>
    {texto && <p className="max-w-md">{texto}</p>}
    {accion && <div className="mt-2">{accion}</div>}
  </div>
);

export const Cargando = ({ texto = 'Cargando…' }: { texto?: string }) => (
  <div className="space-y-3 rounded-2xl border border-grafito-200 bg-white p-5 dark:border-grafito-800 dark:bg-grafito-900" aria-busy="true" role="status">
    <span className="sr-only">{texto}</span>
    {[40, 100, 85, 70].map((w, k) => <div key={k} className="h-4 animate-pulse rounded bg-grafito-100 dark:bg-grafito-800" style={{ width: `${w}%` }} />)}
  </div>
);

export const ErrorCaja = ({ error, reintentar }: { error: unknown; reintentar?: () => void }) => (
  <div role="alert" className="flex flex-wrap items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-red-900 dark:border-red-900 dark:bg-red-950 dark:text-red-100">
    <AlertTriangle className="mt-0.5 h-5 w-5 flex-none" aria-hidden />
    <div className="flex-1">
      <strong>No se pudo completar la operación.</strong>
      <p>{error instanceof Error ? error.message : String(error)}</p>
    </div>
    {reintentar && <Boton onClick={reintentar}>Reintentar</Boton>}
  </div>
);

export const Aviso = ({ children, tono = 'info' }: { children: ReactNode; tono?: 'info' | 'ambar' | 'rojo' | 'verde' }) => {
  const t = {
    info: 'border-grafito-200 bg-grafito-50 text-grafito-700 dark:border-grafito-700 dark:bg-grafito-800 dark:text-grafito-200',
    ambar: 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100',
    rojo: 'border-red-300 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950 dark:text-red-100',
    verde: 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-100',
  };
  return <div className={cx('rounded-xl border p-3 text-sm', t[tono])}>{children}</div>;
};

export type Tono = 'rojo' | 'ambar' | 'verde' | 'gris' | 'acento';
export const Insignia = ({ tono = 'gris', children }: { tono?: Tono; children: ReactNode }) => {
  const t: Record<Tono, string> = {
    rojo: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200',
    ambar: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200',
    verde: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200',
    gris: 'bg-grafito-100 text-grafito-700 dark:bg-grafito-800 dark:text-grafito-200',
    acento: 'bg-acento-100 text-acento-800 dark:bg-acento-900 dark:text-acento-100',
  };
  return <span className={cx('inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold', t[tono])}>{children}</span>;
};

const claseCampo = 'w-full min-h-12 rounded-xl border border-grafito-300 bg-white px-3 text-base text-grafito-900 placeholder:text-grafito-400 focus:border-acento-500 focus:outline-none focus:ring-2 focus:ring-acento-200 disabled:bg-grafito-100 dark:border-grafito-700 dark:bg-grafito-950 dark:text-grafito-100 dark:focus:ring-acento-800';

export function Campo({ etiqueta, ayuda, error, children }: { etiqueta: string; ayuda?: ReactNode; error?: string; children: ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-sm font-semibold text-grafito-700 dark:text-grafito-200">{etiqueta}</span>
      {children}
      {ayuda && !error && <span className="block text-xs text-grafito-500 dark:text-grafito-400">{ayuda}</span>}
      {error && <span className="block text-sm font-medium text-red-700 dark:text-red-300" role="alert">{error}</span>}
    </label>
  );
}
export const Entrada = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(({ className, ...p }, r) =>
  <input ref={r} {...p} className={cx(claseCampo, className)} />);
export const Selector = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(({ className, ...p }, r) =>
  <select ref={r} {...p} className={cx(claseCampo, className)} />);
export const AreaTexto = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...p }, r) =>
  <textarea ref={r} {...p} className={cx(claseCampo, 'min-h-20 py-2', className)} />);

export function Pestanas<T extends string>({ valor, opciones, onCambio }: { valor: T; opciones: [T, string][]; onCambio: (v: T) => void }) {
  return (
    <div role="tablist" className="flex gap-1 overflow-x-auto rounded-xl bg-grafito-100 p-1 dark:bg-grafito-800">
      {opciones.map(([k, v]) => (
        <button key={k} role="tab" aria-selected={valor === k} onClick={() => onCambio(k)}
          className={cx('min-h-10 whitespace-nowrap rounded-lg px-3 text-sm font-semibold', valor === k ? 'bg-white text-acento-700 shadow-sm dark:bg-grafito-950 dark:text-acento-200' : 'text-grafito-600 hover:text-grafito-900 dark:text-grafito-300')}>
          {v}
        </button>
      ))}
    </div>
  );
}

export function Modal({ titulo, onCerrar, children, pie }: { titulo: string; onCerrar: () => void; children: ReactNode; pie?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && onCerrar();
    document.addEventListener('keydown', tecla);
    ref.current?.querySelector<HTMLElement>('input,select,textarea,button')?.focus();
    return () => document.removeEventListener('keydown', tecla);
  }, [onCerrar]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-grafito-950/50 p-0 sm:items-center sm:p-4" onClick={onCerrar}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={titulo} onClick={(e) => e.stopPropagation()}
        className="max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl dark:bg-grafito-900 sm:max-w-lg sm:rounded-2xl">
        <div className="mb-4 flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">{titulo}</h2>
          <Boton variante="fantasma" onClick={onCerrar} aria-label="Cerrar"><X className="h-5 w-5" /></Boton>
        </div>
        <div className="space-y-4">{children}</div>
        {pie && <div className="mt-5 flex flex-wrap justify-end gap-2">{pie}</div>}
      </div>
    </div>
  );
}

/** Tabla con desplazamiento horizontal en pantallas pequeñas. */
export const Tabla = ({ children }: { children: ReactNode }) => (
  <div className="overflow-x-auto rounded-xl border border-grafito-200 dark:border-grafito-800">
    <table className="w-full min-w-max text-sm [&_td]:px-3 [&_td]:py-2.5 [&_th]:bg-grafito-50 [&_th]:px-3 [&_th]:py-2 [&_th]:text-left [&_th]:text-xs [&_th]:font-semibold [&_th]:uppercase [&_th]:tracking-wide [&_th]:text-grafito-500 dark:[&_th]:bg-grafito-800 dark:[&_th]:text-grafito-300 [&_tbody_tr]:border-t [&_tbody_tr]:border-grafito-100 dark:[&_tbody_tr]:border-grafito-800 [&_tfoot]:border-t-2 [&_tfoot]:border-grafito-200 [&_tfoot]:font-semibold [&_tfoot_td]:px-3 [&_tfoot_td]:py-2">
      {children}
    </table>
  </div>
);

export const Num = ({ children, className }: { children: ReactNode; className?: string }) => <td className={cx('text-right tabular-nums', className)}>{children}</td>;
