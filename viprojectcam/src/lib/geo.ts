import { bearing as tBearing, destination, distance, intersect, point, polygon, featureCollection } from '@turf/turf';
import type { Feature, MultiPolygon, Polygon, Position } from 'geojson';
import type { LatLng, PlanOverlay, Wall } from '../types';

const pt = (p: LatLng) => point([p.lng, p.lat]);
export const toPos = (p: LatLng): Position => [p.lng, p.lat];
export const fromPos = (p: Position): LatLng => ({ lng: p[0], lat: p[1] });

/** Punto a `meters` metros en el rumbo `bearingDeg` (0 = norte, horario). */
export function dest(origin: LatLng, meters: number, bearingDeg: number): LatLng {
  const d = destination(pt(origin), meters / 1000, bearingDeg, { units: 'kilometers' });
  return fromPos(d.geometry.coordinates);
}

export const distM = (a: LatLng, b: LatLng) => distance(pt(a), pt(b), { units: 'kilometers' }) * 1000;
export const bearingDeg = (a: LatLng, b: LatLng) => (tBearing(pt(a), pt(b)) + 360) % 360;

/** Diferencia angular con signo b − a en (−180, 180]. */
export function angleDiff(a: number, b: number) {
  let d = ((b - a) % 360 + 540) % 360 - 180;
  if (d === -180) d = 180;
  return d;
}

/** Anillo de un sector (o corona) entre r0 y r1 metros y entre los rumbos b0 → b1 (horario). */
export function sectorRing(c: LatLng, r0: number, r1: number, b0: number, b1: number, steps = 48): Position[] {
  const span = ((b1 - b0) % 360 + 360) % 360 || 360;
  const n = Math.max(4, Math.ceil((steps * span) / 120));
  const outer: Position[] = [];
  const inner: Position[] = [];
  for (let i = 0; i <= n; i++) {
    const b = b0 + (span * i) / n;
    outer.push(toPos(dest(c, r1, b)));
    if (r0 > 0) inner.push(toPos(dest(c, r0, b)));
  }
  const ring = r0 > 0 ? [...outer, ...inner.reverse()] : [toPos(c), ...outer];
  ring.push(ring[0]);
  return ring;
}

/** Sector centrado en `bearing` con apertura `hfov`. */
export const coneRing = (c: LatLng, r0: number, r1: number, bearing: number, hfov: number) =>
  sectorRing(c, r0, r1, bearing - hfov / 2, bearing + hfov / 2);

/** Proyección local (m) alrededor de un origen: x = este, y = norte. */
function metersPerDeg(lat: number) {
  const f = (lat * Math.PI) / 180;
  return {
    kLat: 111_132.92 - 559.82 * Math.cos(2 * f) + 1.175 * Math.cos(4 * f),
    kLng: 111_412.84 * Math.cos(f) - 93.5 * Math.cos(3 * f),
  };
}

export function toLocal(o: LatLng, p: LatLng) {
  const { kLat, kLng } = metersPerDeg(o.lat);
  return { x: (p.lng - o.lng) * kLng, y: (p.lat - o.lat) * kLat };
}

export function fromLocal(o: LatLng, x: number, y: number): LatLng {
  const { kLat, kLng } = metersPerDeg(o.lat);
  return { lat: o.lat + y / kLat, lng: o.lng + x / kLng };
}

function segIntersect(
  p1: { x: number; y: number },
  p2: { x: number; y: number },
  p3: { x: number; y: number },
  p4: { x: number; y: number },
) {
  const d = (p2.x - p1.x) * (p4.y - p3.y) - (p2.y - p1.y) * (p4.x - p3.x);
  if (Math.abs(d) < 1e-12) return false;
  const t = ((p3.x - p1.x) * (p4.y - p3.y) - (p3.y - p1.y) * (p4.x - p3.x)) / d;
  const u = ((p3.x - p1.x) * (p2.y - p1.y) - (p3.y - p1.y) * (p2.x - p1.x)) / d;
  return t > 1e-9 && t < 1 - 1e-9 && u >= 0 && u <= 1;
}

/** ¿El segmento a–b cruza el muro? */
export function segmentCrossesWall(a: LatLng, b: LatLng, w: Wall) {
  const o = a;
  return segIntersect(toLocal(o, a), toLocal(o, b), toLocal(o, w.a), toLocal(o, w.b));
}

export const isObstructed = (cam: LatLng, target: LatLng, walls: Wall[]) =>
  walls.some((w) => segmentCrossesWall(cam, target, w));

/**
 * Sombra 2D de un muro desde la cámara: A → proy(A) → arco → proy(B) → B,
 * proyectada a `radius` (> alcance) y recortada al cono.
 */
export function wallShadow(
  cam: LatLng,
  wall: Wall,
  radius: number,
  cone: Position[],
): Feature<Polygon | MultiPolygon> | null {
  const dA = distM(cam, wall.a);
  const dB = distM(cam, wall.b);
  if (dA < 0.05 || dB < 0.05 || (dA >= radius && dB >= radius)) return null;
  const bA = bearingDeg(cam, wall.a);
  const bB = bearingDeg(cam, wall.b);
  const span = angleDiff(bA, bB);
  if (Math.abs(span) < 1e-6) return null;
  const R = Math.max(radius * 1.2, dA + 1, dB + 1);
  const steps = Math.max(2, Math.ceil(Math.abs(span) / 3));
  const arc: Position[] = [];
  for (let i = 0; i <= steps; i++) arc.push(toPos(dest(cam, R, bA + (span * i) / steps)));
  const ring = [toPos(wall.a), ...arc, toPos(wall.b), toPos(wall.a)];
  try {
    return intersect(featureCollection([polygon([ring]), polygon([cone])])) as Feature<Polygon | MultiPolygon> | null;
  } catch {
    return null;
  }
}

/** Esquinas de un plano [TL, TR, BR, BL] según anclaje, rotación y m/px. */
export function overlayCorners(o: Pick<PlanOverlay, 'anchor' | 'rotationDeg' | 'metersPerPixel' | 'imageW' | 'imageH'>) {
  return [
    [0, 0],
    [o.imageW, 0],
    [o.imageW, o.imageH],
    [0, o.imageH],
  ].map((px) => imagePxToLatLng(o, px as [number, number]));
}

/** Punto del mapa → píxel de imagen del plano (inversa de overlayCorners). */
export function latLngToImagePx(o: Pick<PlanOverlay, 'anchor' | 'rotationDeg' | 'metersPerPixel'>, p: LatLng): [number, number] {
  const { x, y } = toLocal(o.anchor, p);
  const r = (o.rotationDeg * Math.PI) / 180;
  // ejes de la imagen: u hacia el este rotado, v hacia el sur rotado
  const u = x * Math.cos(r) - y * Math.sin(r);
  const v = -(x * Math.sin(r) + y * Math.cos(r));
  return [u / o.metersPerPixel, v / o.metersPerPixel];
}

/** Píxel de imagen → punto del mapa. */
export function imagePxToLatLng(o: Pick<PlanOverlay, 'anchor' | 'rotationDeg' | 'metersPerPixel'>, px: [number, number]): LatLng {
  const u = px[0] * o.metersPerPixel;
  const v = px[1] * o.metersPerPixel;
  const r = (o.rotationDeg * Math.PI) / 180;
  // u en rumbo 90+r → (cos r, −sin r); v en rumbo 180+r → (−sin r, −cos r)
  const x = u * Math.cos(r) - v * Math.sin(r);
  const y = -u * Math.sin(r) - v * Math.cos(r);
  return fromLocal(o.anchor, x, y);
}

/** Calibración: m/px a partir de dos puntos en px de imagen y la medida real. */
export function metersPerPixelFromCalibration(p1: [number, number], p2: [number, number], realM: number) {
  const px = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
  if (px <= 0) throw new Error('Los dos puntos de calibración coinciden');
  return realM / px;
}

export const fmtM = (m: number, dec = 1) =>
  Number.isFinite(m) ? `${m.toLocaleString('es-ES', { maximumFractionDigits: dec, minimumFractionDigits: dec })} m` : '∞';
