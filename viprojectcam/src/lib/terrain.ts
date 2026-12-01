import type { LatLng } from '../types';
import { dest } from './geo';
import { PERSON_HEIGHT_M } from './optics';

/**
 * Relieve del terreno (altura sobre el nivel del mar) con el modelo digital de elevaciones público de
 * Mapzen/AWS «Terrarium» (en España viene del EU-DEM, ~25 m de malla). Sin clave y con CORS.
 * No incluye edificios ni árboles: eso se marca con muros.
 */
const Z = 14;
const URL = (x: number, y: number) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${Z}/${x}/${y}.png`;
const tiles = new Map<string, Float32Array | 'cargando' | 'error'>();
const listeners = new Set<() => void>();
let version = 0;
let failures = 0;

export const terrainVersion = () => version;
export function onTerrain(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
/** ¿Hay problemas para descargar el relieve (sin conexión, red bloqueada)? */
export const terrainUnavailable = () => failures > 3 && ![...tiles.values()].some((t) => t instanceof Float32Array);

const n = 2 ** Z;
const tileXY = (p: LatLng) => {
  const x = ((p.lng + 180) / 360) * n;
  const lat = (p.lat * Math.PI) / 180;
  const y = ((1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) / 2) * n;
  return { x, y };
};

async function load(x: number, y: number) {
  const key = `${x}/${y}`;
  tiles.set(key, 'cargando');
  try {
    const r = await fetch(URL(x, y));
    if (!r.ok) throw new Error(String(r.status));
    const bmp = await createImageBitmap(await r.blob());
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(bmp, 0, 0);
    const d = ctx.getImageData(0, 0, 256, 256).data;
    const out = new Float32Array(256 * 256);
    for (let i = 0; i < out.length; i++) out[i] = d[i * 4] * 256 + d[i * 4 + 1] + d[i * 4 + 2] / 256 - 32768;
    tiles.set(key, out);
    version++;
    listeners.forEach((f) => f());
  } catch {
    tiles.set(key, 'error');
    failures++;
  }
}

/** Pide (si faltan) las teselas de relieve que cubren un círculo. */
export function ensureTerrain(center: LatLng, radiusM: number) {
  if (typeof document === 'undefined') return;
  const r = Math.min(radiusM, 6000);
  const a = tileXY(dest(dest(center, r, 0), r, 270));
  const b = tileXY(dest(dest(center, r, 180), r, 90));
  for (let x = Math.floor(a.x); x <= Math.floor(b.x); x++)
    for (let y = Math.floor(a.y); y <= Math.floor(b.y); y++) if (!tiles.has(`${x}/${y}`)) void load(x, y);
}

/** Altura del terreno sobre el nivel del mar (m) o null si aún no está descargada. */
export function elevationAt(p: LatLng): number | null {
  const { x, y } = tileXY(p);
  const px = (x - Math.floor(x)) * 256 - 0.5;
  const py = (y - Math.floor(y)) * 256 - 0.5;
  const get = (ix: number, iy: number) => {
    let tx = Math.floor(x);
    let ty = Math.floor(y);
    if (ix < 0) { tx--; ix += 256; } else if (ix > 255) { tx++; ix -= 256; }
    if (iy < 0) { ty--; iy += 256; } else if (iy > 255) { ty++; iy -= 256; }
    const t = tiles.get(`${tx}/${ty}`);
    return t instanceof Float32Array ? t[iy * 256 + ix] : null;
  };
  const x0 = Math.floor(px);
  const y0 = Math.floor(py);
  const fx = px - x0;
  const fy = py - y0;
  const a = get(x0, y0), b = get(x0 + 1, y0), c = get(x0, y0 + 1), d = get(x0 + 1, y0 + 1);
  if (a == null || b == null || c == null || d == null) return null;
  return a * (1 - fx) * (1 - fy) + b * fx * (1 - fy) + c * (1 - fx) * fy + d * fx * fy;
}

export interface TerrainRay {
  /** Distancias de muestreo (m) y altura del suelo respecto al pie de la cámara. */
  d: number[];
  g: number[];
  /** ¿Se ve una persona (1,8 m) en cada muestra? (no la tapa una loma) */
  visible: boolean[];
}

/** Perfil del terreno en una dirección, relativo al suelo al pie de la cámara. */
export function terrainRay(origin: LatLng, ground0: number, eyeM: number, bearing: number, maxM: number): TerrainRay | null {
  const d: number[] = [];
  const g: number[] = [];
  const visible: boolean[] = [];
  let maxSlope = -Infinity;
  for (let s = 1; s <= maxM; s += Math.max(2, s * 0.025)) {
    const e = elevationAt(dest(origin, s, bearing));
    if (e == null) return null;
    const rel = e - ground0;
    d.push(s);
    g.push(rel);
    visible.push((rel + PERSON_HEIGHT_M - eyeM) / s >= maxSlope - 1e-6);
    maxSlope = Math.max(maxSlope, (rel - eyeM) / s);
  }
  return { d, g, visible };
}

/** Distancia a la que un rayo que baja `angleDeg` bajo la horizontal corta el terreno (Infinity si no lo corta). */
export function rayHit(ray: TerrainRay, eyeM: number, angleDeg: number): number {
  const t = Math.tan((angleDeg * Math.PI) / 180);
  let prevD = 0;
  let prevZ = eyeM; // altura del rayo sobre el suelo en d = 0
  for (let k = 0; k < ray.d.length; k++) {
    const z = eyeM - ray.d[k] * t - ray.g[k];
    if (z <= 0) {
      // interpolación lineal entre la muestra anterior y esta
      const f = prevZ / (prevZ - z);
      return prevD + (ray.d[k] - prevD) * f;
    }
    prevD = ray.d[k];
    prevZ = z;
  }
  return Infinity;
}
