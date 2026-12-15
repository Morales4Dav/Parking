import type { CameraProduct, DORI, PlacedCamera } from '../types';
import { SENSOR_WIDTH_MM, hfovFromSensor } from './optics';

/** Datos de una cámara genérica (fuera de catálogo) que escribe el usuario. */
export interface GenericSpec {
  kind: 'visible' | 'termica' | 'biespectro';
  form: CameraProduct['form'];
  /** Visible: resolución y formato de sensor. */
  w: number;
  h: number;
  sensor: string;
  lensMinMm: number;
  lensMaxMm: number;
  irM?: number;
  /** Ángulos y DORI de ficha (opcionales): si se escriben, mandan sobre el cálculo. */
  hfovMinDeg?: number;
  hfovMaxDeg?: number;
  dori?: DORI;
  /** Térmica: resolución térmica y tamaño de píxel. */
  thermal?: { w: number; h: number; pitchUm: number };
  /** Biespectro: su canal visible (resolución, sensor, focal fija e IR). */
  vis?: { w: number; h: number; sensor: string; lensMm: number; irM?: number };
}

export const GENERIC_ID = 'GENERICA';
export const GENERIC_LABEL = 'Cámara genérica';

export const GENERIC_KIND_LABEL: Record<GenericSpec['kind'], string> = { visible: 'Visible', termica: 'Térmica', biespectro: 'Biespectro' };

export const defaultGeneric = (kind: GenericSpec['kind']): GenericSpec =>
  kind === 'termica'
    ? { kind, form: 'bullet', w: 384, h: 288, sensor: '12 µm', lensMinMm: 15, lensMaxMm: 15, thermal: { w: 384, h: 288, pitchUm: 12 } }
    : kind === 'biespectro'
    ? { kind, form: 'bullet', w: 384, h: 288, sensor: '12 µm', lensMinMm: 15, lensMaxMm: 15, thermal: { w: 384, h: 288, pitchUm: 12 }, vis: { w: 2688, h: 1520, sensor: '1/2.8"', lensMm: 8, irM: 40 } }
    : { kind, form: 'bullet', w: 2688, h: 1520, sensor: '1/2.8"', lensMinMm: 2.8, lensMaxMm: 2.8, irM: 30 };

export const VISIBLE_RESOLUTIONS = [
  { label: '2 MP · 1920×1080', w: 1920, h: 1080 },
  { label: '3 MP · 2304×1296', w: 2304, h: 1296 },
  { label: '4 MP · 2560×1440', w: 2560, h: 1440 },
  { label: '4 MP · 2688×1520', w: 2688, h: 1520 },
  { label: '5 MP · 2592×1944', w: 2592, h: 1944 },
  { label: '6 MP · 3200×1800', w: 3200, h: 1800 },
  { label: '8 MP · 3840×2160', w: 3840, h: 2160 },
  { label: '12 MP · 4000×3000', w: 4000, h: 3000 },
];
export const THERMAL_RESOLUTIONS = [
  { w: 160, h: 120 }, { w: 256, h: 192 }, { w: 384, h: 288 }, { w: 400, h: 300 }, { w: 640, h: 480 }, { w: 640, h: 512 }, { w: 1280, h: 1024 },
];

/** Criterio Johnson (persona 0,75 m, vehículo 2,3 m; 1,5 / 6 / 12 px), igual que en el importador. */
export function johnsonFrom(focalMm: number, pitchUm: number) {
  const ifov = (pitchUm * 1e-3) / focalMm;
  const c = (size: number, n: number) => Math.round(size / (ifov * n));
  return { det: [c(0.75, 1.5), c(2.3, 1.5)] as [number, number], rec: [c(0.75, 6), c(2.3, 6)] as [number, number], ide: [c(0.75, 12), c(2.3, 12)] as [number, number] };
}

const cache = new Map<string, CameraProduct>();

/** Convierte los datos escritos por el usuario en un producto que el resto de la app entiende. */
export function genericProduct(g: GenericSpec): CameraProduct {
  const key = JSON.stringify(g);
  const hit = cache.get(key);
  if (hit) return hit;
  const vari = g.lensMaxMm > g.lensMinMm;
  const dori = g.dori && g.dori.D > 0 && g.dori.O > 0 && g.dori.R > 0 && g.dori.I > 0 ? g.dori : undefined;
  let p: CameraProduct;
  if ((g.kind === 'termica' || g.kind === 'biespectro') && g.thermal) {
    const sw = (g.thermal.w * g.thermal.pitchUm) / 1000;
    p = {
      id: GENERIC_ID, displayRef: `${GENERIC_LABEL} ${g.kind === 'biespectro' ? 'biespectro' : 'térmica'}`, brand: 'Genérica', category: 'termica', form: g.form,
      resolution: { mp: Math.round((g.thermal.w * g.thermal.h) / 1e4) / 100, w: g.thermal.w, h: g.thermal.h },
      sensor: `${g.thermal.pitchUm} µm`,
      lens: { type: vari ? 'varifocal' : 'fija', minMm: g.lensMinMm, maxMm: g.lensMaxMm },
      hfovDeg: { atMin: g.hfovMinDeg ?? hfovFromSensor(sw, g.lensMinMm), ...(vari ? { atMax: g.hfovMaxDeg ?? hfovFromSensor(sw, g.lensMaxMm) } : {}) },
      thermal: { ...g.thermal, johnson: johnsonFrom(g.lensMinMm, g.thermal.pitchUm) },
      sources: { lens: 'ficha', hfov: g.hfovMinDeg ? 'ficha' : 'calculado' },
      active: true, specsPending: [],
      ...(g.kind === 'biespectro' && g.vis
        ? { channels: [{ kind: 'visible' as const, linked: true, resolution: { mp: Math.max(1, Math.round((g.vis.w * g.vis.h) / 1e6)), w: g.vis.w, h: g.vis.h }, sensor: g.vis.sensor, lens: { type: 'fija' as const, minMm: g.vis.lensMm, maxMm: g.vis.lensMm }, irM: g.vis.irM }] }
        : {}),
    };
  } else {
    const sw = SENSOR_WIDTH_MM[g.sensor] ?? 5.1;
    p = {
      id: GENERIC_ID, displayRef: GENERIC_LABEL, brand: 'Genérica', category: g.form === 'ptz' ? 'ptz' : 'ip', form: g.form,
      resolution: { mp: Math.max(1, Math.round((g.w * g.h) / 1e6)), w: g.w, h: g.h }, sensor: g.sensor, sensorWidthMm: sw,
      lens: { type: vari ? (g.form === 'ptz' ? 'motorizada' : 'varifocal') : 'fija', minMm: g.lensMinMm, maxMm: g.lensMaxMm },
      hfovDeg: { atMin: g.hfovMinDeg ?? hfovFromSensor(sw, g.lensMinMm), ...(vari ? { atMax: g.hfovMaxDeg ?? hfovFromSensor(sw, g.lensMaxMm) } : {}) },
      irM: g.irM,
      ...(dori ? { dori: { atMin: dori } } : {}),
      sources: { lens: 'ficha', hfov: g.hfovMinDeg ? 'ficha' : 'calculado', ...(dori ? { dori: 'ficha' as const } : {}), resolution: 'ficha', sensor: 'ficha' },
      active: true, specsPending: [],
    };
  }
  cache.set(key, p);
  return p;
}

export const isGeneric = (cam: Pick<PlacedCamera, 'generic'>) => !!cam.generic;
