import type { LatLng, Markup } from '../types';
import { dest, distM, fmtM, fromLocal, toLocal, toPos } from './geo';

export const SHAPE_KINDS: Markup['kind'][] = ['linea', 'poligono', 'rectangulo', 'circulo'];
export const SHAPE_LABEL: Partial<Record<Markup['kind'], string>> = { linea: 'Línea', poligono: 'Polígono', rectangulo: 'Rectángulo', circulo: 'Círculo' };

/** Las cuatro esquinas de un rectángulo dado por dos esquinas opuestas (alineado norte-sur). */
export function rectCorners(a: LatLng, b: LatLng): LatLng[] {
  return [a, { lat: a.lat, lng: b.lng }, b, { lat: b.lat, lng: a.lng }];
}

export function circleRing(c: LatLng, r: number, steps = 72): LatLng[] {
  return Array.from({ length: steps }, (_, i) => dest(c, r, (360 * i) / steps));
}

/** Contorno de una figura (polígono) o recorrido (línea). */
export function shapePoints(m: Pick<Markup, 'kind' | 'points'>): { pts: LatLng[]; closed: boolean } | null {
  const p = m.points;
  if (m.kind === 'linea' && p.length >= 2) return { pts: p, closed: false };
  if (m.kind === 'poligono' && p.length >= 3) return { pts: p, closed: true };
  if (m.kind === 'poligono' && p.length === 2) return { pts: p, closed: false };
  if (m.kind === 'rectangulo' && p.length === 2) return { pts: rectCorners(p[0], p[1]), closed: true };
  if (m.kind === 'circulo' && p.length === 2) return { pts: circleRing(p[0], distM(p[0], p[1])), closed: true };
  return null;
}

export function shapeGeo(markups: Pick<Markup, 'id' | 'kind' | 'points' | 'color'>[], selectedId: string | null): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = [];
  for (const m of markups) {
    const s = shapePoints(m);
    if (!s) continue;
    const coords = s.pts.map(toPos);
    features.push({
      type: 'Feature',
      properties: { id: m.id, color: m.color ?? '#1d4ed8', selected: m.id === selectedId },
      geometry: s.closed ? { type: 'Polygon', coordinates: [[...coords, coords[0]]] } : { type: 'LineString', coordinates: coords },
    });
  }
  return { type: 'FeatureCollection', features };
}

/** Área (m²) de un polígono en coordenadas locales. */
export function areaM2(pts: LatLng[]) {
  const o = pts[0];
  const q = pts.map((p) => toLocal(o, p));
  let a = 0;
  for (let i = 0; i < q.length; i++) {
    const j = (i + 1) % q.length;
    a += q[i].x * q[j].y - q[j].x * q[i].y;
  }
  return Math.abs(a) / 2;
}

const pathM = (pts: LatLng[], closed: boolean) =>
  pts.reduce((s, p, i) => (i ? s + distM(pts[i - 1], p) : s), 0) + (closed && pts.length > 2 ? distM(pts[pts.length - 1], pts[0]) : 0);

const fmtArea = (a: number) => (a >= 10000 ? `${(a / 10000).toLocaleString('es-ES', { maximumFractionDigits: 2 })} ha` : `${Math.round(a).toLocaleString('es-ES')} m²`);

/** Medida de la figura (longitud, área, radio) y dónde poner la etiqueta. */
export function shapeMeasure(m: Markup): { text: string; at: LatLng } | null {
  const s = shapePoints(m);
  if (!s) return null;
  const o = s.pts[0];
  const loc = s.pts.map((p) => toLocal(o, p));
  const cx = loc.reduce((t, p) => t + p.x, 0) / loc.length;
  const cy = loc.reduce((t, p) => t + p.y, 0) / loc.length;
  const center = fromLocal(o, cx, cy);
  if (m.kind === 'linea') return { text: fmtM(pathM(m.points, false), 1), at: m.points[Math.floor((m.points.length - 1) / 2)] };
  if (m.kind === 'circulo') {
    const r = distM(m.points[0], m.points[1]);
    return { text: `r ${fmtM(r, 1)} · ${fmtArea(Math.PI * r * r)}`, at: m.points[0] };
  }
  if (m.kind === 'rectangulo') {
    const [a, b] = m.points;
    const w = distM(a, { lat: a.lat, lng: b.lng });
    const h = distM(a, { lat: b.lat, lng: a.lng });
    return { text: `${fmtM(w, 1)} × ${fmtM(h, 1)} · ${fmtArea(w * h)}`, at: center };
  }
  return { text: `${fmtArea(areaM2(s.pts))} · perímetro ${fmtM(pathM(s.pts, true), 0)}`, at: center };
}
