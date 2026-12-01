import type { Feature, FeatureCollection, Geometry } from 'geojson';
import type { CameraProduct, Floor, LatLng, PlacedCamera, Project } from '../types';
import { analyticsRange, type AnalyticsResult } from './analytics';
import { productFor } from '../data/catalog';
import { cameraOptics, doriLevelAt, fractionAbove, ppmAt, DORI_COLOR, type CameraOptics } from './optics';
import { coneRing, dest, distM, isObstructed, rayWallDistance, sectorRing, toPos, wallShadow } from './geo';

export interface CameraState {
  cam: PlacedCamera;
  product: CameraProduct;
  optics: CameraOptics;
  targetDistM: number;
  targetBearing: number;
  targetPos: LatLng;
  obstructed: boolean;
  ppm: number;
  level: ReturnType<typeof doriLevelAt>;
  inFov: boolean;
  /** Por qué no se ve el objetivo (si no se ve). */
  outReason?: 'zona ciega' | 'fuera del ángulo' | 'más allá del alcance';
  /** Porcentaje de imagen con cielo: sobre suelo llano y teniendo en cuenta los muros más altos que la cámara. */
  sky: { flatPct: number; withWallsPct: number; blockedByWalls: boolean } | null;
  /** Radio del haz que se dibuja: el alcance máximo o el recorte elegido con el tirador. */
  shownM: number;
  /** Banda DORI a la que está enganchado el recorte (si lo está). */
  shownLevel?: 'D' | 'O' | 'R' | 'I';
  /** Alcance con la analítica que lleve (la propia o la del proyecto). */
  analytics: AnalyticsResult | null;
}

/**
 * Cielo visible en la imagen. Se recorren 31 columnas de la imagen; en cada una el «horizonte» es el
 * mayor de 0° (suelo llano) y el ángulo de elevación del borde superior de los muros que corta ese rayo.
 */
export function skyInImage(cam: PlacedCamera, optics: CameraOptics, floor: Floor) {
  if (!optics.usesTilt) return null;
  const tilt = optics.tiltDeg;
  const flat = fractionAbove(tilt, optics.vfovDeg, 0);
  const N = 31;
  const halfH = Math.tan((optics.hfovDeg * Math.PI) / 360);
  let sum = 0;
  let blocked = false;
  for (let i = 0; i < N; i++) {
    const u = -1 + (2 * i) / (N - 1); // posición horizontal en la imagen
    const off = (Math.atan(u * halfH) * 180) / Math.PI;
    let elev = 0;
    for (const w of floor.walls) {
      const d = rayWallDistance(cam.position, cam.bearingDeg + off, w);
      if (d == null || w.heightM <= cam.heightM) continue;
      const e = (Math.atan((w.heightM - cam.heightM) / d) * 180) / Math.PI;
      if (e > elev) { elev = e; blocked = true; }
    }
    sum += fractionAbove(tilt, optics.vfovDeg, elev);
  }
  return { flatPct: flat * 100, withWallsPct: (sum / N) * 100, blockedByWalls: blocked };
}

/** Radio dibujado: nunca más allá del alcance máximo con el zoom actual. */
export function shownRange(cam: PlacedCamera, optics: CameraOptics): { shownM: number; shownLevel?: 'D' | 'O' | 'R' | 'I' } {
  const r = cam.displayRange;
  const max = optics.reachM;
  if (r?.level) return { shownM: Math.min(optics.dori[r.level], max), shownLevel: optics.dori[r.level] <= max ? r.level : undefined };
  if (r?.m) return { shownM: Math.max(1, Math.min(r.m, max)) };
  return { shownM: max };
}

export function cameraState(cam: PlacedCamera, floor: Floor, project?: Pick<Project, 'analytics'>): CameraState | null {
  const product = productFor(cam);
  if (!product) return null;
  const optics = cameraOptics(product, cam);
  const targetDistM = cam.targetDistanceM ?? Math.max(1, Math.min(optics.dori.R, optics.reachM) * 1.2);
  const targetBearing = cam.targetBearingDeg ?? cam.bearingDeg;
  const targetPos = dest(cam.position, targetDistM, targetBearing);
  const off = Math.abs((((targetBearing - cam.bearingDeg) % 360) + 540) % 360 - 180);
  const inFov = off <= optics.hfovDeg / 2 + 0.01 && targetDistM >= optics.blindM && targetDistM <= Math.max(optics.farM, 0);
  const obstructed = isObstructed(cam.position, targetPos, floor.walls);
  const ppm = ppmAt(targetDistM, optics.pxH, optics.hfovDeg);
  return {
    cam,
    product,
    optics,
    targetDistM,
    targetBearing,
    targetPos,
    obstructed,
    ppm,
    level: inFov && !obstructed ? doriLevelAt(targetDistM, optics.dori) : null,
    inFov,
    outReason: inFov ? undefined : off > optics.hfovDeg / 2 + 0.01 ? 'fuera del ángulo' : targetDistM < optics.blindM ? 'zona ciega' : 'más allá del alcance',
    sky: skyInImage(cam, optics, floor),
    analytics: analyticsRange(cam, product, optics, project),
    ...shownRange(cam, optics),
  };
}

const fc = (features: Feature[]): FeatureCollection => ({ type: 'FeatureCollection', features });
const poly = (ring: number[][], props: Record<string, unknown>): Feature => ({
  type: 'Feature',
  properties: props,
  geometry: { type: 'Polygon', coordinates: [ring] },
});
const line = (coords: number[][], props: Record<string, unknown>): Feature => ({
  type: 'Feature',
  properties: props,
  geometry: { type: 'LineString', coordinates: coords },
});

export interface SceneOptions {
  dori: boolean;
  ir: boolean;
  ciega: boolean;
  sombras: boolean;
  analitica?: boolean;
  project?: Pick<Project, 'analytics'>;
  selectedId?: string | null;
  /** En el informe: la cámara protagonista; el resto se atenúa. */
  focusId?: string | null;
}

export function buildScene(floor: Floor, o: SceneOptions) {
  const bands: Feature[] = [];
  const blind: Feature[] = [];
  const outlines: Feature[] = [];
  const ir: Feature[] = [];
  const shadows: Feature[] = [];
  const targets: Feature[] = [];
  const analytics: Feature[] = [];
  const clipped: Feature[] = [];
  const ptzRing: Feature[] = [];
  const analyticsEdge: Feature[] = [];
  const states: CameraState[] = [];

  for (const cam of floor.devices) {
    const st = cameraState(cam, floor, o.project);
    if (!st) continue;
    states.push(st);
    const { optics: op } = st;
    const dim = o.focusId ? (o.focusId === cam.id ? 1 : 0.25) : o.selectedId && o.selectedId !== cam.id ? 0.7 : 1;
    const opacity = (o.selectedId === cam.id || o.focusId === cam.id ? 0.42 : 0.3) * dim;
    const reach = st.shownM;
    const b = cam.bearingDeg;
    const h = op.hfovDeg;

    // PTZ: círculo de 360° con el alcance del IR (o, sin dato, la detección a zoom máximo) y el haz con el zoom actual
    if (st.product.category === 'ptz' || st.product.form === 'ptz') {
      const ringM = st.product.irM ?? op.dori.D;
      ptzRing.push(poly(sectorRing(cam.position, 0, ringM, 0, 360, 96), { cam: cam.id, opacity: dim, radius: ringM }));
    }

    if (o.dori) {
      const edges: [number, number, string][] = [
        [op.dori.O, op.dori.D, DORI_COLOR.D],
        [op.dori.R, op.dori.O, DORI_COLOR.O],
        [op.dori.I, op.dori.R, DORI_COLOR.R],
        [0, op.dori.I, DORI_COLOR.I],
      ];
      for (const [r0, r1, color] of edges) {
        const a = Math.max(r0, o.ciega ? op.blindM : 0);
        const z = Math.min(r1, reach);
        if (z - a > 0.05) bands.push(poly(coneRing(cam.position, a, z, b, h), { color, opacity, cam: cam.id }));
      }
    }
    outlines.push(line(coneRing(cam.position, 0, reach, b, h), { cam: cam.id, opacity: dim, selected: o.selectedId === cam.id }));
    if (op.reachM < op.dori.D - 0.5 && reach >= op.reachM - 0.01) {
      // Alcance de detección que la inclinación no deja aprovechar: contorno discontinuo
      const arc = sectorRing(cam.position, op.dori.D, op.dori.D + 0.001, b - h / 2, b + h / 2).slice(0, -1);
      clipped.push(line(arc.slice(0, Math.floor(arc.length / 2)), { cam: cam.id, opacity: dim }));
    }

    if (o.ciega && op.blindM > 0.05) blind.push(poly(coneRing(cam.position, 0, Math.min(op.blindM, reach), b, h), { cam: cam.id, opacity: dim }));

    if (o.ir && op.irM) {
      const arc = sectorRing(cam.position, op.irM, op.irM + 0.001, b - h / 2, b + h / 2).slice(0, -1);
      const half = Math.floor(arc.length / 2);
      ir.push(line(arc.slice(0, half), { cam: cam.id, opacity: dim }));
    }

    if (o.sombras && floor.walls.length) {
      const cone = coneRing(cam.position, 0, reach, b, h);
      for (const w of floor.walls) {
        const sh = wallShadow(cam.position, w, reach, cone);
        if (sh) shadows.push({ ...sh, properties: { cam: cam.id, opacity: dim } } as Feature);
      }
    }

    const aR = st.analytics ? Math.min(st.analytics.reachM, reach) : 0;
    if (o.analitica !== false && st.analytics && aR > op.blindM + 0.5) {
      const a0 = o.ciega ? op.blindM : 0;
      analytics.push(poly(coneRing(cam.position, a0, aR, b, h), { cam: cam.id, opacity: 0.28 * dim }));
      const arc = sectorRing(cam.position, aR, aR + 0.001, b - h / 2, b + h / 2).slice(0, -1);
      analyticsEdge.push(line(arc.slice(0, Math.floor(arc.length / 2)), { cam: cam.id, opacity: dim }));
    }

    if (o.selectedId === cam.id || o.focusId === cam.id) {
      targets.push(line([toPos(cam.position), toPos(st.targetPos)], { obstructed: st.obstructed }));
    }
  }

  const walls = fc(
    floor.walls.map((w) =>
      line([toPos(w.a), toPos(w.b)], { id: w.id, kind: w.kind, selected: o.selectedId === w.id }),
    ),
  );
  const rulers = fc(
    floor.markups
      .filter((m) => m.kind === 'regla' && m.points.length === 2)
      .map((m) => line(m.points.map(toPos), { id: m.id, selected: o.selectedId === m.id })),
  );
  const rulerEnds = fc(
    floor.markups
      .filter((m) => m.kind === 'regla')
      .flatMap((m) => m.points.map((p) => ({ type: 'Feature', properties: { id: m.id }, geometry: { type: 'Point', coordinates: toPos(p) } }) as Feature<Geometry>)),
  );

  return {
    states,
    bands: fc(bands),
    blind: fc(blind),
    outlines: fc(outlines),
    analytics: fc(analytics),
    clipped: fc(clipped),
    ptzRing: fc(ptzRing),
    analyticsEdge: fc(analyticsEdge),
    ir: fc(ir),
    shadows: fc(shadows),
    targets: fc(targets),
    walls,
    rulers,
    rulerEnds,
  };
}

/** Caja que contiene los conos de las cámaras indicadas (para encuadres e informe). */
export function sceneBounds(states: CameraState[], ids?: string[]): [[number, number], [number, number]] | null {
  const pts: LatLng[] = [];
  for (const s of states) {
    if (ids && !ids.includes(s.cam.id)) continue;
    pts.push(s.cam.position);
    const r = s.shownM;
    const { bearingDeg: b } = s.cam;
    const h = s.optics.hfovDeg;
    for (const a of [b - h / 2, b - h / 4, b, b + h / 4, b + h / 2]) pts.push(dest(s.cam.position, r, a));
    if (ids) pts.push(s.targetPos);
  }
  if (!pts.length) return null;
  const lngs = pts.map((p) => p.lng);
  const lats = pts.map((p) => p.lat);
  return [
    [Math.min(...lngs), Math.min(...lats)],
    [Math.max(...lngs), Math.max(...lats)],
  ];
}

export const rulerLength = (pts: LatLng[]) => (pts.length === 2 ? distM(pts[0], pts[1]) : 0);
