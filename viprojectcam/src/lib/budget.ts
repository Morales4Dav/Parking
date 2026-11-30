import type { Project } from '../types';
import { CATEGORY_LABEL, FORM_LABEL, productById } from '../data/catalog';

/** De momento el presupuesto solo lista cámaras IP (sin soportes, cajas, grabadores ni licencias). */
export type BudgetCategory = 'Cámaras';
export const BUDGET_CATEGORIES: BudgetCategory[] = ['Cámaras'];

export interface BudgetLine {
  key: string;
  category: BudgetCategory;
  reference: string;
  description: string;
  cameras: string[];
  origin: 'Del plano';
  computedUnits: number;
  units: number;
}

const sortLabels = (a: string, b: string) => (parseInt(a.slice(1), 10) || 0) - (parseInt(b.slice(1), 10) || 0);

/** Listado de material derivado del plano (sin precios): una línea por referencia de cámara. */
export function budgetLines(project: Project): BudgetLine[] {
  const devices = project.floors.flatMap((f) => f.devices);
  const byProduct = new Map<string, string[]>();
  for (const d of devices) byProduct.set(d.productId, [...(byProduct.get(d.productId) ?? []), d.label]);
  return [...byProduct].map(([pid, labels]) => {
    const p = productById(pid);
    const lens = p ? (p.lens.maxMm > p.lens.minMm ? `${p.lens.minMm}–${p.lens.maxMm} mm` : `${p.lens.minMm} mm`) : '';
    const key = `cam:${pid}`;
    return {
      key,
      category: 'Cámaras' as const,
      reference: pid,
      description: p ? `${p.brand} · ${CATEGORY_LABEL[p.category]} ${FORM_LABEL[p.form].toLowerCase()} ${p.resolution.mp} MP · ${lens}` : 'Producto no encontrado',
      cameras: labels.sort(sortLabels),
      origin: 'Del plano' as const,
      computedUnits: labels.length,
      units: project.budgetUnits?.[key] ?? labels.length,
    };
  });
}
