import type { PlacedCamera, Project } from '../types';
import { CATEGORY_LABEL, FORM_LABEL, productFor, refOf } from '../data/catalog';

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
  /** Forma de la cámara (para el icono). */
  form?: import('../types').CameraProduct['form'];
}

const sortLabels = (a: string, b: string) => (parseInt(a.slice(1), 10) || 0) - (parseInt(b.slice(1), 10) || 0);

/** Listado de material derivado del plano (sin precios): una línea por referencia de cámara. */
export function budgetLines(project: Project): BudgetLine[] {
  const devices = project.floors.flatMap((f) => f.devices);
  const groups = new Map<string, { cams: PlacedCamera[] }>();
  for (const d of devices) {
    // las genéricas se agrupan por sus datos, el resto por referencia
    const key = d.generic ? `gen:${JSON.stringify(d.generic)}` : `cam:${d.productId}`;
    groups.set(key, { cams: [...(groups.get(key)?.cams ?? []), d] });
  }
  return [...groups].map(([key, { cams }]) => {
    const p = productFor(cams[0]);
    const lens = p ? (p.lens.maxMm > p.lens.minMm ? `${p.lens.minMm}–${p.lens.maxMm} mm` : `${p.lens.minMm} mm`) : '';
    const labels = cams.map((c) => c.label).sort(sortLabels);
    const res = p?.thermal && p.category === 'termica' ? `${p.thermal.w}×${p.thermal.h} ${p.thermal.pitchUm} µm` : `${p?.resolution.mp} MP`;
    return {
      key,
      category: 'Cámaras' as const,
      reference: p ? refOf(p) : cams[0].productId,
      description: p ? `${p.brand} · ${CATEGORY_LABEL[p.category]} ${FORM_LABEL[p.form].toLowerCase()} ${res} · ${lens}` : 'Producto no encontrado',
      cameras: labels,
      form: p?.form,
      origin: 'Del plano' as const,
      computedUnits: labels.length,
      units: project.budgetUnits?.[key] ?? labels.length,
    };
  });
}
