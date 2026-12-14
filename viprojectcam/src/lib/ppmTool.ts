import type { CameraProduct } from '../types';
import { SENSOR_WIDTH_MM, focalForHfov, hfovAtFocal, ppmAt, sceneWidth } from './optics';

/**
 * Calculadora de píxeles por metro (analíticas de comportamiento: EPI, chaleco, gafas, casco…).
 * El fabricante de la analítica da los px/m que necesita; con la altura de la cámara y la distancia
 * al objetivo se calcula qué resolución y qué óptica hacen falta, y qué cámaras del catálogo llegan.
 */
export interface PpmInput {
  /** px/m que pide la analítica. */
  ppm: number;
  /** Altura de la cámara (m). */
  heightM: number;
  /** Distancia horizontal al objetivo (m). */
  distanceM: number;
  /** Altura del detalle a analizar (m): cabeza ≈ 1,7, pecho ≈ 1,3. */
  targetHeightM: number;
  /** Anchura mínima de escena que se quiere cubrir a esa distancia (m), opcional. */
  minSceneM?: number;
}

/** Distancia real cámara → objetivo (en diagonal, por la diferencia de alturas). */
export const slantM = (i: PpmInput) => Math.hypot(i.distanceM, i.heightM - i.targetHeightM);

export const RESOLUTIONS = [
  { mp: 2, w: 1920 },
  { mp: 4, w: 2560 },
  { mp: 5, w: 2880 },
  { mp: 8, w: 3840 },
  { mp: 12, w: 4000 },
];

/** Sensor de referencia para dar la focal orientativa. */
export const REF_SENSOR = '1/2.8"';

export interface GenericRow { mp: number; w: number; maxSceneM: number; maxHfovDeg: number; focalMm: number }

/** Por resolución: la escena más ancha que mantiene los px/m, su ángulo y la focal aproximada. */
export function genericRows(i: PpmInput): GenericRow[] {
  const d = slantM(i);
  const sw = SENSOR_WIDTH_MM[REF_SENSOR];
  return RESOLUTIONS.map(({ mp, w }) => {
    const maxSceneM = w / i.ppm;
    const maxHfovDeg = (2 * Math.atan(maxSceneM / (2 * d)) * 180) / Math.PI;
    const focalMm = sw / (2 * Math.tan((maxHfovDeg * Math.PI) / 360));
    return { mp, w, maxSceneM, maxHfovDeg, focalMm };
  });
}

export interface CatalogFit {
  product: CameraProduct;
  focalMm: number;
  hfovDeg: number;
  ppm: number;
  sceneM: number;
}

/**
 * Cámaras del catálogo que llegan a los px/m: la focal más abierta que aún los cumple
 * (fija si su ángulo ya basta; varifocal ajustada). Primero las de menos megapíxeles y más escena.
 */
export function catalogFits(i: PpmInput, list: CameraProduct[]): CatalogFit[] {
  const d = slantM(i);
  const out: CatalogFit[] = [];
  for (const p of list) {
    if (p.active === false || p.category === 'ptz' || p.category === 'termica' || p.form === 'fisheye') continue;
    const w = p.resolution?.w;
    if (!w || !p.hfovDeg?.atMin || !p.lens) continue;
    const maxHfov = (2 * Math.atan(w / i.ppm / (2 * d)) * 180) / Math.PI;
    let focal = p.lens.minMm;
    let hfov = hfovAtFocal(p, focal);
    if (hfov > maxHfov) {
      if (p.lens.maxMm <= p.lens.minMm || hfovAtFocal(p, p.lens.maxMm) > maxHfov) continue;
      focal = focalForHfov(p, maxHfov);
      hfov = hfovAtFocal(p, focal);
    }
    const ppm = ppmAt(d, w, hfov);
    if (ppm < i.ppm * 0.98) continue;
    const sceneM = sceneWidth(d, hfov);
    if (i.minSceneM && sceneM < i.minSceneM) continue;
    out.push({ product: p, focalMm: focal, hfovDeg: hfov, ppm, sceneM });
  }
  return out.sort((a, b) => (a.product.resolution?.mp ?? 0) - (b.product.resolution?.mp ?? 0) || b.sceneM - a.sceneM);
}

