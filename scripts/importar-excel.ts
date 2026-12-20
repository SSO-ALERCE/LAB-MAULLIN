/**
 * Importador del Excel «Consolidado Laboratorio 2026».
 *
 * Uso:   npm run importar -- "C:\ruta\Consolidado Laboratorio 2026.xlsx"
 *
 * No se conecta a ninguna base de datos ni usa claves: lee el Excel y genera dos archivos:
 *   - sql/05_carga_inicial.sql  → se pega en el SQL Editor de Supabase (carga insumos, lotes, saldos y OC históricas)
 *   - src/api/semilla.json      → datos del modo demostración (npm run dev:mock)
 *
 * Aplica scripts/equivalencias.json (nombres, categorías, unidades) y las correcciones de lotes aprobadas.
 * Si hay datos que no puede interpretar, se detiene y los informa: no "arregla" nada en silencio.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as XLSX from 'xlsx';

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ruta = process.argv[2];
if (!ruta) { console.error('Indique la ruta del Excel: npm run importar -- "ruta/al/archivo.xlsx"'); process.exit(1); }

interface Equiv {
  categorias: string[];
  insumos: Record<string, { nombre: string; categoria: string; unidad: string; requiere_frio: boolean; precio_hoja: string | null }>;
  precios_sin_stock: { hoja: string; nombre: string | null; categoria: string; crear: boolean }[];
  correcciones_lotes: { fila: number; insumo: string; lote: string; vencimiento?: string; nuevo_lote?: string }[];
}
const eq: Equiv = JSON.parse(readFileSync(resolve(raiz, 'scripts/equivalencias.json'), 'utf8'));

const libro = XLSX.read(readFileSync(ruta), { cellDates: false });
const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const hoja = (prefijo: string) => {
  const n = libro.SheetNames.find((x) => norm(x).startsWith(norm(prefijo)));
  if (!n) throw new Error(`No encontré la hoja «${prefijo}» en el Excel.`);
  return XLSX.utils.sheet_to_json<unknown[]>(libro.Sheets[n], { header: 1, raw: true, defval: null });
};

/** Número de serie de Excel, «dd-mm-aaaa» o «dd/mm/aaaa» → AAAA-MM-DD (o null si no es una fecha real). */
function fecha(v: unknown): string | null {
  if (v === null || v === '') return null;
  if (typeof v === 'number') {
    const d = new Date(Math.round((v - 25569) * 86400000));
    return d.toISOString().slice(0, 10);
  }
  const m = String(v).trim().match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (!m) return null;
  const [d, mes, a] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const f = new Date(Date.UTC(a, mes - 1, d));
  if (f.getUTCMonth() !== mes - 1 || f.getUTCDate() !== d) return null; // 31-11 o 15-19 no existen
  return f.toISOString().slice(0, 10);
}
const texto = (v: unknown) => (v === null || v === undefined ? '' : String(v)).trim();
const problemas: string[] = [];

// ---------- Precios ----------
const precios = new Map<string, { pres: number | null; valor: number }>();
for (const f of hoja('VALORES INSUMOS').slice(1)) {
  const n = texto(f[0]);
  if (n) precios.set(n, { pres: Number(f[1]) || null, valor: Number(f[2]) || 0 });
}
const precioUnitario = (nombreHoja: string | null, unidad: string) => {
  if (!nombreHoja) return null;
  const p = precios.get(nombreHoja);
  if (!p) { problemas.push(`Precio «${nombreHoja}» no está en la hoja VALORES INSUMOS`); return null; }
  // Si se cuenta por unidad y el precio es por presentación (ej. caja de 100), se divide.
  return unidad === 'unid.' && p.pres && p.pres > 1 ? Math.round((p.valor / p.pres) * 100) / 100 : p.valor;
};

// ---------- Catálogo ----------
const categorias = eq.categorias.map((nombre, k) => ({ id: k + 1, nombre }));
const catId = (n: string) => categorias.find((c) => c.nombre === n)?.id ?? null;
type Ins = { id: string; codigo: string; nombre: string; nombre_excel: string | null; categoria_id: number | null; unidad: string; stock_minimo: number; requiere_frio: boolean; precio_unitario: number | null; activo: boolean };
const insumos = new Map<string, Ins>(); // por nombre propuesto (varios nombres del Excel pueden unificarse)

const filas = hoja('Inventario actual');
type Fila = { fila: number; ins: string; lote: string; venc: string | null; cant: number };
const leidas: Fila[] = [];
filas.slice(1).forEach((f, k) => {
  const fila = k + 2, original = texto(f[0]);
  if (!original) return;
  const e = eq.insumos[original];
  if (!e) { problemas.push(`Fila ${fila}: «${original}» no tiene equivalencia en scripts/equivalencias.json`); return; }
  if (!insumos.has(e.nombre)) insumos.set(e.nombre, {
    id: randomUUID(), codigo: '', nombre: e.nombre, nombre_excel: original, categoria_id: catId(e.categoria), unidad: e.unidad,
    stock_minimo: 0, requiere_frio: e.requiere_frio, precio_unitario: precioUnitario(e.precio_hoja, e.unidad), activo: true,
  });
  let lote = texto(f[1]).toUpperCase(), venc = fecha(f[2]);
  const cant = Number(f[3]);
  const corr = eq.correcciones_lotes.find((c) => c.fila === fila && c.insumo === original && c.lote === lote);
  if (corr?.vencimiento) venc = corr.vencimiento;
  if (corr?.nuevo_lote) lote = corr.nuevo_lote;
  if (!lote) problemas.push(`Fila ${fila}: «${original}» no tiene N° de lote`);
  if (!venc && texto(f[2])) problemas.push(`Fila ${fila}: «${original}» lote ${lote} tiene una fecha inválida («${texto(f[2])}»)`);
  if (!(cant > 0)) problemas.push(`Fila ${fila}: «${original}» lote ${lote} tiene cantidad inválida («${texto(f[3])}»)`);
  leidas.push({ fila, ins: e.nombre, lote, venc, cant });
});
for (const p of eq.precios_sin_stock) {
  if (!p.crear || !p.nombre || insumos.has(p.nombre)) continue;
  const pr = precios.get(p.hoja);
  insumos.set(p.nombre, {
    id: randomUUID(), codigo: '', nombre: p.nombre, nombre_excel: p.hoja, categoria_id: catId(p.categoria), unidad: 'unid.', stock_minimo: 0,
    requiere_frio: false, precio_unitario: pr ? precioUnitario(p.hoja, 'unid.') : null, activo: true,
  });
}
[...insumos.values()].sort((a, b) => a.nombre.localeCompare(b.nombre)).forEach((i, k) => { i.codigo = `INS-${String(k + 1).padStart(3, '0')}`; });

// ---------- Lotes: se unen filas repetidas del mismo insumo y lote ----------
const lotes = new Map<string, { id: string; insumo_id: string; lote: string; vencimiento: string | null; cant: number; filas: number[] }>();
for (const r of leidas) {
  const ins = insumos.get(r.ins)!, k = `${ins.id}|${r.lote}`;
  const l = lotes.get(k);
  if (!l) { lotes.set(k, { id: randomUUID(), insumo_id: ins.id, lote: r.lote, vencimiento: r.venc, cant: r.cant, filas: [r.fila] }); continue; }
  if (l.vencimiento !== r.venc) problemas.push(`«${r.ins}» lote ${r.lote}: filas ${l.filas.join(', ')} y ${r.fila} tienen vencimientos distintos (${l.vencimiento} / ${r.venc}). Agregue una corrección.`);
  l.cant += r.cant; l.filas.push(r.fila);
}

// ---------- OC históricas ----------
const ocs = hoja('Orden de compras').slice(1).filter((f) => texto(f[1]) || texto(f[2])).map((f) => ({
  id: randomUUID(), codigo_mp: texto(f[1]).toUpperCase() || null, n_orden_interna: texto(f[0]) || null, proveedor: texto(f[2]) || 'Sin proveedor',
  tipo: texto(f[5]) || null, fecha: fecha(f[4]), estado: 'historica' as const, descripcion: texto(f[3]) || null, monto_total: Number(f[6]) || 0,
  creada_por: null, creado_en: new Date().toISOString(),
}));

if (problemas.length) {
  console.error('\nNo se generó nada. Revise estos datos:\n - ' + problemas.join('\n - '));
  process.exit(1);
}

// ---------- Salidas ----------
const ins = [...insumos.values()];
const lts = [...lotes.values()];
const destinatarios = ['Toma de muestras', 'Urgencia', 'Hospitalizados', 'Hematología', 'Bioquímica', 'Microbiología', 'Inmunología']
  .map((nombre, k) => ({ id: k + 1, nombre, tipo: 'servicio' as const, activo: true }));
const ahora = new Date().toISOString();
const semilla = {
  categorias, destinatarios, ocs, ocItems: [],
  insumos: ins,
  lotes: lts.map(({ id, insumo_id, lote, vencimiento }) => ({ id, insumo_id, lote, vencimiento })),
  movimientos: lts.map((l, k) => ({
    id: k + 1, tipo: 'saldo_inicial', lote_id: l.id, cantidad: l.cant, usuario_id: null, destinatario_id: null, comprobante: null,
    oc_id: null, proveedor: null, motivo: 'Saldo inicial importado del Excel', origen_id: null, creado_en: ahora,
  })),
};
writeFileSync(resolve(raiz, 'src/api/semilla.json'), JSON.stringify(semilla));

const q = (v: unknown) => (v === null || v === undefined ? 'null' : typeof v === 'number' || typeof v === 'boolean' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
const sql: string[] = [
  '-- =====================================================================',
  '-- 05_carga_inicial.sql · GENERADO por scripts/importar-excel.ts (no editar a mano)',
  `-- Origen: ${ruta.split(/[\\/]/).pop()} · ${ins.length} insumos · ${lts.length} lotes · ${ocs.length} OC históricas`,
  '-- Ejecutar UNA sola vez, después de 01 a 04.',
  '-- =====================================================================',
  'begin;',
  "do $$ begin if exists (select 1 from public.insumos) then raise exception 'Ya hay insumos cargados: la carga inicial solo se ejecuta una vez.'; end if; end $$;",
  '',
  ...categorias.map((c) => `insert into public.categorias (id, nombre) values (${c.id}, ${q(c.nombre)}) on conflict (id) do update set nombre = excluded.nombre;`),
  `select setval('public.categorias_id_seq', ${categorias.length});`,
  '',
  ...ins.map((i) => `insert into public.insumos (id, codigo, nombre, nombre_excel, categoria_id, unidad, stock_minimo, requiere_frio, precio_unitario) values (${[i.id, i.codigo, i.nombre, i.nombre_excel, i.categoria_id, i.unidad, i.stock_minimo, i.requiere_frio, i.precio_unitario].map(q).join(', ')});`),
  '',
  ...lts.map((l) => `insert into public.lotes (id, insumo_id, lote, vencimiento) values (${[l.id, l.insumo_id, l.lote, l.vencimiento].map(q).join(', ')});`),
  '',
  ...lts.map((l) => `insert into public.movimientos (tipo, lote_id, cantidad, motivo) values ('saldo_inicial', ${q(l.id)}, ${l.cant}, ${q(`Saldo inicial importado del Excel (fila${l.filas.length > 1 ? 's' : ''} ${l.filas.join(', ')})`)});`),
  '',
  ...ocs.map((o) => `insert into public.ordenes_compra (id, codigo_mp, n_orden_interna, proveedor, tipo, fecha, estado, descripcion, monto_total) values (${[o.id, o.codigo_mp, o.n_orden_interna, o.proveedor, o.tipo, o.fecha, 'historica', o.descripcion, o.monto_total].map(q).join(', ')});`),
  '',
  `insert into public.auditoria (accion, detalle) values ('Carga inicial', ${q(`${ins.length} insumos, ${lts.length} lotes y ${ocs.length} OC históricas importadas del Excel`)});`,
  'commit;',
  '',
];
writeFileSync(resolve(raiz, 'sql/05_carga_inicial.sql'), sql.join('\n'));
const total = lts.reduce((s, l) => s + l.cant, 0);
console.log(`Listo: ${ins.length} insumos (${leidas.length} filas del inventario → ${lts.length} lotes, ${total} unidades en total), ${ocs.length} OC históricas.`);
console.log('Generado: sql/05_carga_inicial.sql y src/api/semilla.json');
