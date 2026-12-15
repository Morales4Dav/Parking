import type { PlacedCamera, Project } from '../types';
import { ACC_LABEL, POLES, chosenAcc } from './mounts';
import { CATEGORY_LABEL, FORM_LABEL, productFor, refOf } from '../data/catalog';
import { analyticsById } from '../data/analytics';
import { resolveAnalytics } from './analytics';
import { MEDIUM_LABEL, NET_KIND_LABEL, netProduct } from '../data/network';
import { analyzeNetwork } from './network';
import { planRecording } from './recording';
import { cameraPower, solarKit, solarSizing } from './power';

/** De momento el presupuesto solo lista cámaras IP (sin soportes, cajas, grabadores ni licencias). */
export type BudgetCategory = 'Cámaras' | 'Grabación' | 'Analítica' | 'Alimentación' | 'Soportes' | 'Comunicaciones';
export const BUDGET_CATEGORIES: BudgetCategory[] = ['Cámaras', 'Grabación', 'Analítica', 'Alimentación', 'Soportes', 'Comunicaciones'];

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
  return [...cameraLines, ...recorderLines(project), ...analyticsLines(project), ...powerLines(project), ...mountLines(project), ...networkLines(project)];
}

/** Alimentación: el kit solar de cada cámara que va con panel solar (y el inyector PoE si lo necesita). */
export function powerLines(project: Project): BudgetLine[] {
  const kits = new Map<string, string[]>();
  const inj: string[] = [];
  const pending: string[] = [];
  for (const f of project.floors) {
    for (const cam of f.devices) {
      if (cam.parentId || cam.power?.mode !== 'solar') continue;
      const p = productFor(cam);
      if (!p) continue;
      const loads = [cam, ...f.devices.filter((d) => d.parentId === cam.id)].flatMap((c) => { const q = productFor(c); return q ? [{ power: cameraPower(q, c), product: q }] : []; });
      const sz = solarSizing(cam.position, loads, cam.power.kitId);
      if (sz.chosen) kits.set(sz.chosen.kit.id, [...(kits.get(sz.chosen.kit.id) ?? []), cam.label]);
      else pending.push(cam.label);
      if (sz.needsPoeInjector) inj.push(cam.label);
    }
  }
  const line = (key: string, ref: string, desc: string, labels: string[]): BudgetLine => ({
    key, category: 'Alimentación', reference: ref, description: desc, cameras: labels.sort(sortLabels), origin: 'Del plano', computedUnits: labels.length, units: project.budgetUnits?.[key] ?? labels.length,
  });
  const out = [...kits].map(([id, labels]) => {
    const k = solarKit(id)!;
    return line(`pow:${id}`, id, `Sistema de alimentación autónoma · panel ${k.panelW} W · batería ${Math.round(k.batteryWh)} Wh`, labels);
  });
  if (pending.length) out.push(line('pow:pendiente', 'Kit solar (a definir)', 'Ningún kit llega al consumo: escribe el consumo medio o elige un kit', pending));
  if (inj.length) out.push(line('pow:inyector', 'Inyector PoE 12 V (genérico)', 'Para cámaras que solo se alimentan por PoE desde un kit de 12 V', inj));
  return out;
}

/** Soportes, cajas y postes de cada cámara según su montaje. */
export function mountLines(project: Project): BudgetLine[] {
  const by = new Map<string, { desc: string; labels: string[] }>();
  const add = (ref: string, desc: string, label: string) => { const e = by.get(ref) ?? { desc, labels: [] }; e.labels.push(label); by.set(ref, e); };
  for (const f of project.floors) {
    for (const cam of f.devices) {
      if (cam.parentId || !cam.mount) continue;
      const p = productFor(cam);
      if (!p) continue;
      if (cam.mount.pole) { const pole = POLES.find((x) => x.id === cam.mount!.pole); if (pole) add(pole.id, `Poste de ${String(pole.heightM).replace('.', ',')} m`, cam.label); }
      for (const r of chosenAcc(cam, p)) { const a = p.acc?.find((x) => x.r === r); if (a) add(r, ACC_LABEL[a.t], cam.label); }
    }
  }
  return [...by].map(([ref, e]) => ({
    key: `mnt:${ref}`, category: 'Soportes' as const, reference: ref, description: e.desc, cameras: e.labels.sort(sortLabels), origin: 'Del plano' as const, computedUnits: e.labels.length, units: project.budgetUnits?.[`mnt:${ref}`] ?? e.labels.length,
  }));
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
    // La térmica anticiega (·AC) lleva la analítica de su cámara principal
    const parent = d.parentId ? devices.find((x) => x.id === d.parentId) : undefined;
    const r = resolveAnalytics(parent ? { ...d, analytics: parent.analytics } : d, p, project);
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

/** Comunicaciones: equipos por producto (con sus etiquetas) y metros de cable por producto. */
function networkLines(project: Project): BudgetLine[] {
  const lines: BudgetLine[] = [];
  const push = (key: string, ref: string, desc: string, labels: string[], units: number) =>
    lines.push({ key, category: 'Comunicaciones', reference: ref, description: desc, cameras: labels, origin: 'Del plano', computedUnits: units, units: project.budgetUnits?.[key] ?? units });
  for (const f of project.floors) {
    const groups = new Map<string, string[]>();
    for (const n of f.nodes ?? []) {
      groups.set(n.productId, [...(groups.get(n.productId) ?? []), n.label]);
      if (n.antennaId) groups.set(n.antennaId, [...(groups.get(n.antennaId) ?? []), n.label]);
    }
    for (const [id, labels] of groups) {
      const p = netProduct(id);
      const kind = f.nodes?.find((n) => n.productId === id)?.kind;
      // Los kits de puente punto a punto traen las dos radios
      const units = p?.kit2 ? Math.ceil(labels.length / 2) : labels.length;
      push(`net:${id}`, p?.generic ? `${kind ? NET_KIND_LABEL[kind] : 'Equipo'} (genérico)` : id, p?.name ?? id, labels.sort(), units);
    }
    for (const c of analyzeNetwork(project, f).cable) {
      const p = netProduct(c.productId);
      const m = Math.ceil(c.meters - 1e-6);
      push(`net:${c.productId}`, p?.generic ? `${MEDIUM_LABEL[c.medium]} (genérico)` : c.productId, `${p?.name ?? c.productId} · metros (${c.count} ${c.count === 1 ? 'tramo' : 'tramos'}, holgura incluida)`, [], m);
    }
  }
  return lines;
}

/** Grabación: el grabador recomendado (o el elegido) y sus discos. */
function recorderLines(project: Project): BudgetLine[] {
  const plan = planRecording(project);
  const c = plan.chosen;
  if (!c) return [];
  const push = (key: string, ref: string, desc: string, units: number): BudgetLine => ({
    key, category: 'Grabación', reference: ref, description: desc, cameras: [], origin: 'Del plano', computedUnits: units, units: project.budgetUnits?.[key] ?? units,
  });
  const n = c.nvr;
  const bays = n.hdd ?? 1;
  return [
    push(`rec:${n.id}`, n.id, `${n.description ?? `Grabador ${n.brand}`} · ${plan.channels === 1 ? '1 canal' : `${plan.channels} canales`} en el plano`, c.units),
    push(`rec:hdd${c.disks.sizeTB}`, `Disco duro ${c.disks.sizeTB} TB (genérico)`, `Disco duro de videovigilancia ${c.disks.sizeTB} TB · ${c.disks.n} de ${bays} ${bays === 1 ? 'bahía' : 'bahías'} por grabador · ${plan.days} días`, c.disks.n * c.units),
  ];
}
