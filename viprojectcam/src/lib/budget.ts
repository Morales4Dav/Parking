import type { Project } from '../types';
import { CATEGORY_LABEL, FORM_LABEL, productById } from '../data/catalog';

export type BudgetCategory = 'Cámaras' | 'Analítica' | 'Grabación (sugerido)' | 'Accesorios (sugerido)';
export const BUDGET_CATEGORIES: BudgetCategory[] = ['Cámaras', 'Analítica', 'Grabación (sugerido)', 'Accesorios (sugerido)'];

export interface BudgetLine {
  key: string;
  category: BudgetCategory;
  reference: string;
  description: string;
  cameras: string[];
  origin: 'Del plano' | 'Sugerido';
  computedUnits: number;
  units: number;
  /** Las referencias entre corchetes son genéricas: falta la ref. Visiotech concreta. */
  placeholder: boolean;
}

const sortLabels = (a: string, b: string) => (parseInt(a.slice(1), 10) || 0) - (parseInt(b.slice(1), 10) || 0);
const nextSize = (n: number, sizes: number[]) => sizes.find((s) => s >= n) ?? sizes[sizes.length - 1];

/** Listado de material derivado del plano (sin precios). */
export function budgetLines(project: Project): BudgetLine[] {
  const devices = project.floors.flatMap((f) => f.devices);
  const lines: Omit<BudgetLine, 'units'>[] = [];

  const byProduct = new Map<string, string[]>();
  for (const d of devices) byProduct.set(d.productId, [...(byProduct.get(d.productId) ?? []), d.label]);
  for (const [pid, labels] of byProduct) {
    const p = productById(pid);
    const lens = p ? (p.lens.maxMm > p.lens.minMm ? `${p.lens.minMm}–${p.lens.maxMm} mm` : `${p.lens.minMm} mm`) : '';
    lines.push({
      key: `cam:${pid}`,
      category: 'Cámaras',
      reference: pid,
      description: p ? `${p.brand} · ${CATEGORY_LABEL[p.category]} ${FORM_LABEL[p.form].toLowerCase()} ${p.resolution.mp} MP · ${lens}` : 'Producto no encontrado',
      cameras: labels.sort(sortLabels),
      origin: 'Del plano',
      computedUnits: labels.length,
      placeholder: false,
    });
  }

  const byAnalytics = new Map<string, string[]>();
  for (const d of devices) {
    if (d.analytics?.mode !== 'externa') continue;
    const k = `${d.analytics.vendor ?? 'Otra'} ${d.analytics.product ?? ''}`.trim();
    byAnalytics.set(k, [...(byAnalytics.get(k) ?? []), d.label]);
  }
  for (const [k, labels] of byAnalytics) {
    lines.push({ key: `an:${k}`, category: 'Analítica', reference: `[Licencia ${k}]`, description: 'Analítica perimetral por cámara', cameras: labels.sort(sortLabels), origin: 'Del plano', computedUnits: labels.length, placeholder: true });
  }

  const n = devices.length;
  if (n > 0) {
    const ch = nextSize(n, [4, 8, 16, 32, 64, 128]);
    lines.push({ key: 'rec:nvr', category: 'Grabación (sugerido)', reference: `[NVR ${ch} canales]`, description: `Según nº de cámaras (${n}). Discos y días de grabación en fase 2.`, cameras: [], origin: 'Sugerido', computedUnits: 1, placeholder: true });

    const byForm = new Map<string, string[]>();
    for (const d of devices) {
      const f = productById(d.productId)?.form ?? 'otra';
      byForm.set(f, [...(byForm.get(f) ?? []), d.label]);
    }
    for (const [form, labels] of byForm) {
      const fl = FORM_LABEL[form as keyof typeof FORM_LABEL].toLowerCase();
      lines.push({ key: `acc:soporte:${form}`, category: 'Accesorios (sugerido)', reference: `[Soporte pared ${fl}]`, description: `Compatible con ${fl}`, cameras: labels.sort(sortLabels), origin: 'Sugerido', computedUnits: labels.length, placeholder: true });
      lines.push({ key: `acc:caja:${form}`, category: 'Accesorios (sugerido)', reference: `[Caja de conexiones ${fl}]`, description: `Compatible con ${fl}`, cameras: labels.sort(sortLabels), origin: 'Sugerido', computedUnits: labels.length, placeholder: true });
    }
    const ports = nextSize(n, [4, 8, 16, 24, 48]);
    lines.push({ key: 'acc:switch', category: 'Accesorios (sugerido)', reference: `[Switch PoE ${ports}p]`, description: `${n} puertos PoE usados`, cameras: [], origin: 'Sugerido', computedUnits: Math.ceil(n / 48), placeholder: true });
  }

  return lines.map((l) => ({ ...l, units: project.budgetUnits?.[l.key] ?? l.computedUnits }));
}
