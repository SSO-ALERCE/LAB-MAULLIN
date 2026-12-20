// Exportación a Excel (SheetJS) y PDF con membrete (jsPDF + autotable).
// Las librerías se cargan solo al exportar, para que la app abra rápido en el celular.
import type { Parametros } from '../api/tipos';
import { fFechaHora } from './formato';

export type Celda = string | number | null;
export interface Informe { titulo: string; subtitulo?: string; columnas: string[]; filas: Celda[][]; total?: Celda[] }
export interface Firma { rotulo: string; nombre: string; cargo: string }

const archivo = (nombre: string) => `${nombre.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w]+/g, '-').toLowerCase()}-${new Date().toISOString().slice(0, 10)}`;

export async function exportarExcel(inf: Informe, p: Parametros, emisor: string) {
  const XLSX = await import('xlsx');
  const encabezado = [[`${p.establecimiento} · ${p.unidad}`], [inf.titulo], ...(inf.subtitulo ? [[inf.subtitulo]] : []), [`Emitido ${fFechaHora(new Date().toISOString())} por ${emisor}`], []];
  const hoja = XLSX.utils.aoa_to_sheet([...encabezado, inf.columnas, ...inf.filas, ...(inf.total ? [inf.total] : [])]);
  hoja['!cols'] = inf.columnas.map((c, k) => ({ wch: Math.min(60, Math.max(c.length, ...inf.filas.map((f) => String(f[k] ?? '').length)) + 2) }));
  const libro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(libro, hoja, inf.titulo.slice(0, 31).replace(/[\\/?*[\]:]/g, ' '));
  XLSX.writeFile(libro, archivo(inf.titulo) + '.xlsx');
}

async function documento(horizontal: boolean) {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  return { doc: new jsPDF({ orientation: horizontal ? 'landscape' : 'portrait', unit: 'mm', format: 'letter' }), autoTable };
}

function membrete(doc: import('jspdf').jsPDF, p: Parametros, titulo: string, subtitulo: string | undefined, emisor: string) {
  const ancho = doc.internal.pageSize.getWidth();
  doc.setFillColor(15, 95, 95);
  doc.rect(0, 0, ancho, 4, 'F');
  doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.setTextColor(23, 27, 30);
  doc.text(p.establecimiento, 14, 14);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(92, 102, 108);
  doc.text(`${p.unidad} · Inventario de insumos`, 14, 19.5);
  doc.text(`Emitido ${fFechaHora(new Date().toISOString())}`, ancho - 14, 14, { align: 'right' });
  doc.text(`por ${emisor}`, ancho - 14, 19.5, { align: 'right' });
  doc.setDrawColor(208, 213, 216); doc.line(14, 23, ancho - 14, 23);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(14); doc.setTextColor(23, 27, 30);
  doc.text(titulo, 14, 31);
  let y = 31;
  if (subtitulo) {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(70, 80, 86);
    const l = doc.splitTextToSize(subtitulo, ancho - 28);
    doc.text(l, 14, 37); y = 37 + (l.length - 1) * 4.5;
  }
  return y + 5;
}

function firmas(doc: import('jspdf').jsPDF, lista: Firma[], y: number) {
  const ancho = doc.internal.pageSize.getWidth(), alto = doc.internal.pageSize.getHeight();
  if (y + 45 > alto) { doc.addPage(); y = 25; }
  const col = (ancho - 28 - 10 * (lista.length - 1)) / lista.length;
  lista.forEach((f, k) => {
    const x = 14 + k * (col + 10);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(92, 102, 108);
    doc.text(f.rotulo.toUpperCase(), x, y + 6);
    doc.setDrawColor(70, 80, 86);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(23, 27, 30);
    if (f.nombre) doc.text(f.nombre, x, y + 16);
    doc.line(x, y + 18, x + col, y + 18);
    doc.setFontSize(8); doc.setTextColor(92, 102, 108);
    doc.text('Nombre' + (f.cargo ? ` · ${f.cargo}` : ''), x, y + 22);
    doc.line(x, y + 36, x + col, y + 36);
    doc.text('Firma', x, y + 40);
  });
}

export async function exportarPdf(inf: Informe, p: Parametros, emisor: string, opciones: { firmas?: Firma[]; nota?: string; nombreArchivo?: string } = {}) {
  const { doc, autoTable } = await documento(inf.columnas.length > 6);
  const y = membrete(doc, p, inf.titulo, inf.subtitulo, emisor);
  autoTable(doc, {
    startY: y, head: [inf.columnas], body: inf.filas.map((f) => f.map((c) => (c === null ? '' : typeof c === 'number' ? c.toLocaleString('es-CL') : c))),
    foot: inf.total ? [inf.total.map((c) => (c === null ? '' : typeof c === 'number' ? c.toLocaleString('es-CL') : c))] : undefined,
    styles: { fontSize: 8.5, cellPadding: 1.8, textColor: [23, 27, 30] },
    headStyles: { fillColor: [15, 95, 95], textColor: 255 },
    footStyles: { fillColor: [231, 235, 237], textColor: [23, 27, 30], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [244, 246, 247] },
    margin: { left: 14, right: 14 },
    didDrawPage: () => {
      const n = doc.getNumberOfPages();
      doc.setFontSize(8); doc.setTextColor(124, 134, 140);
      doc.text(`Página ${n}`, doc.internal.pageSize.getWidth() - 14, doc.internal.pageSize.getHeight() - 8, { align: 'right' });
    },
  });
  let fin = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
  if (opciones.nota) {
    doc.setFontSize(9); doc.setTextColor(70, 80, 86);
    const l = doc.splitTextToSize(opciones.nota, doc.internal.pageSize.getWidth() - 28);
    doc.text(l, 14, fin); fin += l.length * 4.5 + 4;
  }
  if (opciones.firmas) firmas(doc, opciones.firmas, fin);
  doc.save(archivo(opciones.nombreArchivo ?? inf.titulo) + '.pdf');
}
