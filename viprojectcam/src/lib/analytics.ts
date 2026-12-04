import type { CameraProduct, PlacedCamera, Project } from '../types';
import { ANALYTICS, analyticsById, type AnalyticsProduct, type AnalyticsRow } from '../data/analytics';
import type { CameraOptics } from './optics';
import { PERSON_HEIGHT_M } from './optics';
import { DAVANTIS_MODELS, davantisKey } from '../data/davantisModels';

/** Analítica integrada en la propia térmica (distancias de su ficha). */
export const CAMERA_ANALYTICS_ID = 'camara';

/** De momento la analítica solo se configura en térmicas. */
export const supportsAnalytics = (p: CameraProduct) => p.category === 'termica' && !!p.thermal;
export const compatibleAnalytics = (p: CameraProduct) => (supportsAnalytics(p) ? ANALYTICS.filter((a) => a.kind === 'termica') : []);

/** Ángulo que ve un píxel (rad). Con tamaño de píxel y focal es exacto: pitch / f. */
export const ifovRad = (pitchUm: number, focalMm: number) => (pitchUm * 1e-3) / focalMm;

/** Píxeles de alto de una persona de 1,8 m a la distancia de detección de una fila de la tabla. */
export const rowPersonPx = (row: AnalyticsRow) => PERSON_HEIGHT_M / (ifovRad(row.pitchUm, row.lensMm) * row.personM);

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/**
 * Criterio de la analítica para un tamaño de píxel: mediana de los px de persona de sus filas con ese
 * pitch (si no hay ninguna, de todas). Davantis DaView S con 12 µm ≈ 15 px.
 */
export function criterionPx(a: AnalyticsProduct, pitchUm: number): number {
  const same = a.rows.filter((r) => Math.abs(r.pitchUm - pitchUm) < 0.5);
  return median((same.length ? same : a.rows).map(rowPersonPx));
}

const vehicleRatio = (a: AnalyticsProduct) => {
  const rs = a.rows.filter((r) => r.vehicleM);
  return rs.length ? median(rs.map((r) => r.vehicleM! / r.personM)) : undefined;
};

export interface AnalyticsResult {
  product?: AnalyticsProduct;
  /** Detección de persona con la analítica, antes de recortar por inclinación. */
  rangeM: number;
  /** Alcance efectivo: limitado además por la inclinación. */
  reachM: number;
  vehicleM?: number;
  /** Fila de la tabla que coincide exactamente con la cámara (si la hay). */
  row?: AnalyticsRow;
  pxRequired?: number;
  method: 'tabla' | 'modelo' | 'criterio-px' | 'manual' | 'camara';
  /** Modelo del documento oficial de Davantis (si la cámara aparece en él). */
  model?: { key: string; blindM: number; hfovDeg: number };
  fromProject: boolean;
}

/** Analítica efectiva de una cámara: la suya si la ha cambiado; si no, la del proyecto. */
export function resolveAnalytics(cam: PlacedCamera, product: CameraProduct, project?: Pick<Project, 'analytics'>) {
  if (!supportsAnalytics(product)) return { id: undefined, fromProject: false, manualM: undefined };
  const choice = cam.analytics?.choice ?? 'proyecto';
  if (choice === 'ninguna') return { id: undefined, fromProject: false, manualM: undefined };
  if (choice === 'manual') return { id: 'manual', fromProject: false, manualM: cam.analytics?.manualRangeM };
  if (choice !== 'proyecto') return { id: choice, fromProject: false, manualM: undefined };
  return { id: project?.analytics?.thermalId, fromProject: true, manualM: undefined };
}

export function analyticsRange(
  cam: PlacedCamera,
  product: CameraProduct,
  optics: CameraOptics,
  project?: Pick<Project, 'analytics'>,
  list: AnalyticsProduct[] = ANALYTICS,
): AnalyticsResult | null {
  const r = resolveAnalytics(cam, product, project);
  if (!r.id) return null;
  if (r.id === CAMERA_ANALYTICS_ID) {
    const ca = product.thermal?.cameraAnalytics;
    if (!ca?.personM) return null;
    return { rangeM: ca.personM, reachM: Math.min(ca.personM, optics.farM), vehicleM: ca.vehicleM, method: 'camara', fromProject: r.fromProject };
  }
  if (r.id === 'manual') {
    if (!r.manualM || r.manualM <= 0) return null;
    return { rangeM: r.manualM, reachM: Math.min(r.manualM, optics.farM), method: 'manual', fromProject: false };
  }
  const a = analyticsById(r.id, list);
  const t = product.thermal;
  if (!a || !a.rows.length || !t) return null;
  const f = optics.focalMm;
  const pitch = t.pitchUm || 17;
  const ratio = vehicleRatio(a);

  // 0) Davantis: documento oficial por modelo de cámara
  if (a.vendor === 'Davantis') {
    const key = davantisKey(product.id);
    const m = key ? DAVANTIS_MODELS[key] : undefined;
    const v = m ? (a.id === 'davantis-daview-lr' ? m.lr : m.s) : undefined;
    if (m && v) {
      return {
        product: a, rangeM: v[0], reachM: Math.min(v[0], optics.farM), pxRequired: undefined,
        method: 'modelo', model: { key: key!, blindM: v[1], hfovDeg: m.hfovDeg }, fromProject: r.fromProject,
      };
    }
  }
  // 1) La cámara coincide con una fila de la tabla: dato del fabricante de la analítica
  const row = a.rows.find((x) => Math.abs(x.lensMm - f) <= 0.3 && Math.abs(x.pitchUm - pitch) < 0.5 && x.w === t.w);
  if (row) {
    return {
      product: a, row, rangeM: row.personM, reachM: Math.min(row.personM, optics.farM),
      vehicleM: row.vehicleM, pxRequired: rowPersonPx(row), method: 'tabla', fromProject: r.fromProject,
    };
  }
  // 2) Si no: criterio de px de esa analítica para ese tamaño de píxel, aplicado a la visión de esta térmica
  const n = criterionPx(a, pitch);
  const rangeM = PERSON_HEIGHT_M / (ifovRad(pitch, f) * n);
  return {
    product: a, rangeM, reachM: Math.min(rangeM, optics.farM), vehicleM: ratio ? rangeM * ratio : undefined,
    pxRequired: n, method: 'criterio-px', fromProject: r.fromProject,
  };
}
