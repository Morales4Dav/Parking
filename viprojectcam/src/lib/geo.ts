import { intersect, polygon, featureCollection } from '@turf/turf';
import type { Feature, MultiPolygon, Polygon, Position } from 'geojson';
import type { LatLng, PlanOverlay, Wall } from '../types';

export const toPos = (p: LatLng): Position => [p.lng, p.lat];
export const fromPos = (p: Position): LatLng => ({ lng: p[0], lat: p[1] });

/*
 * Distancias en metros sobre el elipsoide WGS84 con un plano tangente local (radios de curvatura
 * a la latitud de trabajo). Para las distancias de CCTV (< 5 km) el error frente a la geodésica
 * exacta es < 0,01 %; la fórmula esférica de Turf llegaba al 0,34 %.
 */

/** Punto a `meters` metros en el rumbo `bearingDeg` (0 = norte, horario). */
export function dest(origin: LatLng, meters: number, bearingDeg: number): LatLng {
  const r = (bearingDeg * Math.PI) / 180;
  const x = meters * Math.sin(r);
  const y = meters * Math.cos(r);
  // latitud media para que la escala sea la del tramo, no la del origen
  const mid = fromLocal(origin, x / 2, y / 2);
  const { kLat, kLng } = metersPerDeg(mid.lat);
  return { lat: origin.lat + y / kLat, lng: origin.lng + x / kLng };
}

function deltaM(a: LatLng, b: LatLng) {
  const { kLat, kLng } = metersPerDeg((a.lat + b.lat) / 2);
  return { x: (b.lng - a.lng) * kLng, y: (b.lat - a.lat) * kLat };
}

export const distM = (a: LatLng, b: LatLng) => {
  const { x, y } = deltaM(a, b);
  return Math.hypot(x, y);
};

export const bearingDeg = (a: LatLng, b: LatLng) => {
  const { x, y } = deltaM(a, b);
  return ((Math.atan2(x, y) * 180) / Math.PI + 360) % 360;
};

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

/** Distancia (m) desde `o` hasta el muro siguiendo el rumbo `bearing`, o null si no lo corta. */
export function rayWallDistance(o: LatLng, bearing: number, w: Wall): number | null {
  const r = (bearing * Math.PI) / 180;
  const dx = Math.sin(r);
  const dy = Math.cos(r);
  const a = toLocal(o, w.a);
  const b = toLocal(o, w.b);
  const ex = b.x - a.x;
  const ey = b.y - a.y;
  const den = dx * ey - dy * ex;
  if (Math.abs(den) < 1e-12) return null;
  const t = (a.x * ey - a.y * ex) / den; // distancia a lo largo del rayo
  const u = (a.x * dy - a.y * dx) / den; // posición sobre el muro (0..1)
  return t > 0.05 && u >= 0 && u <= 1 ? t : null;
}

/** Distancia mínima (m) del punto p al segmento a–b. */
export function distToSegmentM(p: LatLng, a: LatLng, b: LatLng) {
  const A = toLocal(p, a);
  const B = toLocal(p, b);
  const ex = B.x - A.x;
  const ey = B.y - A.y;
  const len2 = ex * ex + ey * ey;
  const t = len2 ? Math.max(0, Math.min(1, -(A.x * ex + A.y * ey) / len2)) : 0;
  return Math.hypot(A.x + t * ex, A.y + t * ey);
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
  if (dA < 0.05 || dB < 0.05) return null;
  // Un muro largo puede cruzar el cono con los dos extremos fuera de alcance: se mira la distancia al segmento.
  if (Math.min(dA, dB) >= radius && distToSegmentM(cam, wall.a, wall.b) >= radius) return null;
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

/* ---------- columnas ---------- */

/** Una columna se guarda como un muro de tipo «columna» cuyo tramo a→b es su lado (centrado en su punto). */
export const columnCenter = (w: Pick<Wall, 'a' | 'b'>): LatLng => ({ lat: (w.a.lat + w.b.lat) / 2, lng: (w.a.lng + w.b.lng) / 2 });
export const columnSide = (w: Pick<Wall, 'a' | 'b'>) => Math.max(0.05, distM(w.a, w.b));
/** Columna nueva de `side` m de lado centrada en `c`. */
export const makeColumn = (c: LatLng, side: number) => ({ a: dest(c, side / 2, 270), b: dest(c, side / 2, 90) });
/** Las cuatro esquinas del cuadrado de la columna (alineado norte-sur). */
export function columnCorners(w: Pick<Wall, 'a' | 'b'>): LatLng[] {
  const c = columnCenter(w);
  const h = (columnSide(w) / 2) * Math.SQRT2;
  return [45, 135, 225, 315].map((b) => dest(c, h, b));
}
/**
 * Obstáculos como segmentos: los muros tal cual y cada columna como sus dos diagonales (así tapa igual
 * desde cualquier lado).
 */
export function obstacleSegments(walls: Wall[]): Wall[] {
  const out: Wall[] = [];
  for (const w of walls) {
    if (w.kind !== 'columna') { out.push(w); continue; }
    const [ne, se, sw, nw] = columnCorners(w);
    out.push({ ...w, a: sw, b: ne }, { ...w, id: `${w.id}#2`, a: nw, b: se });
  }
  return out;
}

/**
 * Coordenadas escritas a mano: decimales («-7.7040, -77.6454»), grados-minutos-segundos
 * («7°42'14.38"S 77°38'43.61"W», como Google Earth) o grados y minutos («7°42.24'S 77°38.73'W»).
 * Devuelve null si no son coordenadas.
 */
export function parseCoords(text: string): LatLng | null {
  const s = text.trim().replace(/[″”“]/g, '"').replace(/[′’‘]/g, "'").replace(/º/g, '°');
  const dec = s.match(/^(-?\d+(?:[.,]\d+)?)\s*[,;\s]\s*(-?\d+(?:[.,]\d+)?)$/);
  const num = (v: string) => parseFloat(v.replace(',', '.'));
  let lat: number | undefined;
  let lng: number | undefined;
  if (dec && !(dec[1].includes(',') && dec[2].includes(','))) {
    lat = num(dec[1]);
    lng = num(dec[2]);
  } else {
    const rx = /(-?\d+(?:[.,]\d+)?)\s*°\s*(?:(\d+(?:[.,]\d+)?)\s*'\s*)?(?:(\d+(?:[.,]\d+)?)\s*(?:"|'')\s*)?([NSEWO])?/gi;
    const parts = [...s.matchAll(rx)].filter((m) => m[0].includes('°'));
    if (parts.length !== 2) return null;
    const val = (m: RegExpMatchArray) => {
      const d = num(m[1]);
      const v = Math.abs(d) + (m[2] ? num(m[2]) / 60 : 0) + (m[3] ? num(m[3]) / 3600 : 0);
      const h = (m[4] ?? '').toUpperCase();
      return { v: d < 0 || h === 'S' || h === 'W' || h === 'O' ? -v : v, h };
    };
    const a = val(parts[0]);
    const b = val(parts[1]);
    // Si el primero es E/W, van al revés (lng, lat)
    if (a.h === 'E' || a.h === 'W' || a.h === 'O' || b.h === 'N' || b.h === 'S') [lat, lng] = [b.v, a.v];
    else [lat, lng] = [a.v, b.v];
  }
  if (lat == null || lng == null || !isFinite(lat) || !isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}
