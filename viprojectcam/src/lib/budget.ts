import type { PlacedCamera, Project } from '../types';
import { CATEGORY_LABEL, FORM_LABEL, productFor, refOf } from '../data/catalog';
import { analyticsById } from '../data/analytics';
import { resolveAnalytics } from './analytics';

/** De momento el presupuesto solo lista cámaras IP (sin soportes, cajas, grabadores ni licencias). */
export type BudgetCategory = 'Cámaras' | 'Analítica';
export const BUDGET_CATEGORIES: BudgetCategory[] = ['Cámaras', 'Analítica'];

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
  const cameraLines = [...groups].map(([key, { cams }]) => {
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
  return [...cameraLines, ...analyticsLines(project)];
}

/** Servidores mínimos que cubren n canales (de mayor a menor). */
export function serversFor(n: number, opts: { ref: string; canales: number; desc: string }[]) {
  const sorted = [...opts].sort((a, b) => b.canales - a.canales);
  const out = new Map<string, number>();
  let left = n;
  while (left > 0) {
    const big = sorted[0];
    const fit = [...sorted].reverse().find((o) => o.canales >= left);
    const pick = left > big.canales ? big : fit ?? big;
    out.set(pick.ref, (out.get(pick.ref) ?? 0) + 1);
    left -= pick.canales;
  }
  return out;
}

/** Licencias de analítica: una línea por producto con los canales (cámaras) que la llevan. */
function analyticsLines(project: Project): BudgetLine[] {
  const devices = project.floors.flatMap((f) => f.devices);
  const byProduct = new Map<string, PlacedCamera[]>();
  for (const d of devices) {
    const p = productFor(d);
    if (!p) continue;
    const r = resolveAnalytics(d, p, project);
    const a = r.id ? analyticsById(r.id) : undefined;
    if (!a?.licencia) continue;
    byProduct.set(a.id, [...(byProduct.get(a.id) ?? []), d]);
  }
  const lines: BudgetLine[] = [];
  for (const [id, cams] of byProduct) {
    const a = analyticsById(id)!;
    const labels = cams.map((c) => c.label).sort(sortLabels);
    const push = (ref: string, desc: string, units: number) => {
      const key = `an:${ref}`;
      lines.push({ key, category: 'Analítica', reference: ref, description: desc, cameras: labels, origin: 'Del plano', computedUnits: units, units: project.budgetUnits?.[key] ?? units });
    };
    const ch = `${cams.length} ${cams.length === 1 ? 'canal' : 'canales'}`;
    if (a.licencia?.porCanal) push(a.licencia.porCanal.ref, `${a.licencia.porCanal.desc} · ${ch} en el plano`, cams.length);
    if (a.licencia?.servidor) {
      for (const [ref, units] of serversFor(cams.length, a.licencia.servidor)) {
        const o = a.licencia.servidor.find((x) => x.ref === ref)!;
        push(ref, `${o.desc} · para ${ch} en total`, units);
      }
    }
  }
  return lines;
}

/** Canales de vídeo que tendrá que grabar el NVR: una por cámara más los canales extra de las de 2 canales. */
export function recordingChannels(project: Project) {
  let cams = 0;
  let extra = 0;
  for (const f of project.floors)
    for (const d of f.devices) {
      cams++;
      extra += productFor(d)?.channels?.length ?? 0;
    }
  return { cams, extra, total: cams + extra };
}
