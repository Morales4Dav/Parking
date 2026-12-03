import { getLang, tr } from '../i18n';
import { track } from '../api';
import * as XLSX from 'xlsx';
import type { CameraProduct, LatLng, PlacedCamera, Project } from '../types';
import { CATALOG } from '../data/catalog';
import { budgetLines } from './budget';
import { safeName } from './projectFile';
import { dest } from './geo';

/**
 * Exporta el material a .xlsx. Hoja 1 «Pedido»: Producto | Cantidad (lista para pedir o para volver a
 * importar). Hoja 2 «Detalle»: descripción y cámaras del plano.
 */
export function exportBudgetXlsx(project: Project) {
  track('excel_material', project.id);
  const lines = budgetLines(project).filter((l) => l.units > 0);
  // Idioma: rótulos traducidos (las referencias y lo escrito por el usuario no se tocan)
  const pedido = XLSX.utils.aoa_to_sheet([[tr('Producto'), tr('Cantidad')], ...lines.map((l) => [l.reference, l.units])]);
  pedido['!cols'] = [{ wch: 38 }, { wch: 10 }];
  const detalle = XLSX.utils.aoa_to_sheet([
    [tr('Proyecto'), project.name],
    [tr('Cliente'), project.client ?? ''],
    [tr('Fecha'), new Date().toLocaleDateString(getLang())],
    [],
    [tr('Producto'), tr('Cantidad'), tr('Descripción'), tr('Cámaras en el plano')],
    ...lines.map((l) => [l.reference, l.units, tr(l.description), l.cameras.join(', ')]),
    [],
    [tr('Precios desactivados: se conectarán a la tarifa diaria (PVD/PVI).')],
  ]);
  detalle['!cols'] = [{ wch: 38 }, { wch: 10 }, { wch: 56 }, { wch: 22 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, pedido, tr('Pedido').slice(0, 31));
  XLSX.utils.book_append_sheet(wb, detalle, tr('Detalle').slice(0, 31));
  XLSX.writeFile(wb, `${safeName(project.name)}_material.xlsx`);
}

const norm = (s: string) => s.trim().toUpperCase().replace(/\s+/g, '');

/** Busca una referencia: Visiotech, la que se muestra (Uniview IPC…), la del fabricante o sin «UV-». */
export function findProduct(ref: string): CameraProduct | undefined {
  const r = norm(ref);
  if (!r) return undefined;
  return (
    CATALOG.find((p) => norm(p.id) === r) ??
    CATALOG.find((p) => p.displayRef && norm(p.displayRef) === r) ??
    CATALOG.find((p) => norm(p.id) === `UV-${r}`) ??
    CATALOG.find((p) => p.manufacturerRef && norm(p.manufacturerRef) === r)
  );
}

export interface ImportRow { ref: string; qty: number; product?: CameraProduct }

/**
 * Lee un Excel con columnas Producto | Cantidad (la primera hoja; acepta cabecera o no).
 * Sirve también el Excel que exporta la propia app.
 */
export async function readCamerasXlsx(file: File): Promise<ImportRow[]> {
  const wb = XLSX.read(await file.arrayBuffer());
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, blankrows: false });
  const out: ImportRow[] = [];
  for (const row of rows) {
    const ref = String(row[0] ?? '').trim();
    if (!ref || /^(producto|referencia|ref\.?|modelo|product|reference|model|prodotto|riferimento|modello|produto|referência|modelo|produkt|referenz|modell)$/i.test(ref)) continue;
    const q = Number(String(row[1] ?? '1').replace(',', '.'));
    const qty = Number.isFinite(q) && q > 0 ? Math.min(Math.round(q), 200) : 1;
    out.push({ ref, qty, product: findProduct(ref) });
  }
  return out;
}

/** Coloca las cámaras importadas en filas, alrededor del centro del mapa (cada 8 m), para luego moverlas. */
export function layoutImported(
  rows: ImportRow[],
  center: LatLng,
  make: (productId: string, pos: LatLng) => Omit<PlacedCamera, 'id' | 'label'> | string,
): Omit<PlacedCamera, 'id' | 'label'>[] {
  const ids = rows.filter((r) => r.product).flatMap((r) => Array.from({ length: r.qty }, () => r.product!.id));
  const perRow = Math.max(1, Math.ceil(Math.sqrt(ids.length)));
  const out: Omit<PlacedCamera, 'id' | 'label'>[] = [];
  ids.forEach((id, i) => {
    const col = i % perRow;
    const row = Math.floor(i / perRow);
    const p = dest(dest(center, (col - (perRow - 1) / 2) * 8, 90), row * 8, 180);
    const cam = make(id, p);
    if (typeof cam !== 'string') out.push(cam);
  });
  return out;
}

