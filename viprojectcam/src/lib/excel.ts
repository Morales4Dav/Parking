import * as XLSX from 'xlsx';
import type { Project } from '../types';
import { budgetLines } from './budget';
import { safeName } from './projectFile';

/** Exporta el listado de material a .xlsx (una línea por referencia). */
export function exportBudgetXlsx(project: Project) {
  const lines = budgetLines(project).filter((l) => l.units > 0);
  const rows = [
    ['Proyecto', project.name],
    ['Cliente', project.client ?? ''],
    ['Fecha', new Date().toLocaleDateString('es-ES')],
    [],
    ['Categoría', 'Referencia', 'Descripción', 'Cámaras', 'Origen', 'Uds.'],
    ...lines.map((l) => [l.category, l.reference, l.description, l.cameras.join(', '), l.origin, l.units]),
    [],
    ['Precios desactivados: se conectarán a la tarifa diaria (PVD/PVI).'],
  ];
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = [{ wch: 22 }, { wch: 34 }, { wch: 50 }, { wch: 18 }, { wch: 12 }, { wch: 6 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Material');
  XLSX.writeFile(wb, `${safeName(project.name)}_material.xlsx`);
}
