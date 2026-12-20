// Fechas y números en formato chileno, siempre en la zona horaria America/Santiago.

export const ZONA = 'America/Santiago';

/** Fecha de hoy en Santiago como AAAA-MM-DD. */
export function hoy(ahora: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: ZONA, year: 'numeric', month: '2-digit', day: '2-digit' }).format(ahora);
}

/** Fecha ISO (AAAA-MM-DD o timestamp) → fecha en Santiago AAAA-MM-DD. */
export function diaDe(iso: string): string {
  return iso.length === 10 ? iso : hoy(new Date(iso));
}

/** Mes AAAA-MM en Santiago. */
export const mesDe = (iso: string) => diaDe(iso).slice(0, 7);

/** Suma días a una fecha AAAA-MM-DD. */
export function sumarDias(fecha: string, dias: number): string {
  const d = new Date(fecha + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** Días entre dos fechas AAAA-MM-DD (b − a). */
export function diasEntre(a: string, b: string): number {
  return Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86_400_000);
}

/** 2026-12-19 → 19-12-2026 */
export function fFecha(f: string | null | undefined): string {
  if (!f) return '—';
  const [a, m, d] = diaDe(f).split('-');
  return `${d}-${m}-${a}`;
}

/** Timestamp → 19-12-2026 14:05 (hora de Santiago). */
export function fFechaHora(iso: string): string {
  const p = new Intl.DateTimeFormat('es-CL', {
    timeZone: ZONA, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(new Date(iso));
  const v = (t: string) => p.find((x) => x.type === t)?.value ?? '';
  return `${v('day')}-${v('month')}-${v('year')} ${v('hour')}:${v('minute')}`;
}

const nf = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 2 });
const pf = new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 });
export const fNum = (n: number) => nf.format(n);
export const fPeso = (n: number) => pf.format(Math.round(n)).replace(/\s/g, '');

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
/** 2026-12 → diciembre 2026 */
export const fMes = (m: string) => `${MESES[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;

/** Texto normalizado para búsquedas: sin tildes, minúsculas. */
export const normalizar = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
