import type { CameraProduct, PlacedCamera, Project } from '../types';
import { ANALYTICS, analyticsById, type AnalyticsKind, type AnalyticsProduct } from '../data/analytics';
import type { CameraOptics } from './optics';
import { PERSON_HEIGHT_M } from './optics';

const rad = (d: number) => (d * Math.PI) / 180;

/** Ángulo por píxel (rad), aproximación de ángulo pequeño. */
const ifov = (hfovDeg: number, px: number) => (2 * Math.tan(rad(hfovDeg) / 2)) / px;

/** Píxeles de alto que la analítica necesita sobre una persona de 1,8 m (deducido de su referencia). */
export function requiredPersonPx(a: AnalyticsProduct): number | null {
  if (!a.ref?.px) return null;
  return PERSON_HEIGHT_M / (ifov(a.ref.hfovDeg, a.ref.px) * a.ref.rangeM);
}

export const kindOf = (p: CameraProduct): AnalyticsKind => (p.category === 'termica' ? 'termica' : 'visible');
export const compatibleAnalytics = (p: CameraProduct) => ANALYTICS.filter((a) => a.kind === kindOf(p));

export interface AnalyticsResult {
  product?: AnalyticsProduct;
  /** Alcance de detección de persona con la analítica, antes de recortar por inclinación. */
  rangeM: number;
  /** Alcance efectivo: limitado además por la inclinación (rayo superior). */
  reachM: number;
  pxRequired?: number;
  method: 'criterio-px' | 'escala-fov' | 'manual';
  fromProject: boolean;
}

/** Analítica efectiva de una cámara: la suya si la ha cambiado; si no, la del proyecto según su tipo. */
export function resolveAnalytics(cam: PlacedCamera, product: CameraProduct, project?: Pick<Project, 'analytics'>) {
  const choice = cam.analytics?.choice ?? 'proyecto';
  if (choice === 'ninguna') return { id: undefined, fromProject: false, manualM: undefined };
  if (choice === 'manual') return { id: 'manual', fromProject: false, manualM: cam.analytics?.manualRangeM };
  if (choice !== 'proyecto') return { id: choice, fromProject: false, manualM: undefined };
  const id = kindOf(product) === 'termica' ? project?.analytics?.thermalId : project?.analytics?.visibleId;
  return { id, fromProject: true, manualM: undefined };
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
  if (r.id === 'manual') {
    if (!r.manualM || r.manualM <= 0) return null;
    return { rangeM: r.manualM, reachM: Math.min(r.manualM, optics.farM), method: 'manual', fromProject: false };
  }
  const a = analyticsById(r.id, list);
  if (!a?.ref || a.kind !== kindOf(product)) return null;
  let rangeM: number;
  let pxRequired: number | undefined;
  let method: AnalyticsResult['method'];
  if (a.kind === 'termica') {
    const px = product.thermal?.w;
    const n = requiredPersonPx(a);
    if (!px || !n) return null;
    pxRequired = n;
    rangeM = PERSON_HEIGHT_M / (ifov(optics.hfovDeg, px) * n);
    method = 'criterio-px';
  } else {
    // Visible: la analítica trabaja a una resolución interna fija, así que el alcance escala con el campo de visión.
    rangeM = (a.ref.rangeM * Math.tan(rad(a.ref.hfovDeg) / 2)) / Math.tan(rad(optics.hfovDeg) / 2);
    method = 'escala-fov';
  }
  return { product: a, rangeM, reachM: Math.min(rangeM, optics.farM), pxRequired, method, fromProject: r.fromProject };
}
