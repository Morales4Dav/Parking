import type { Feature, FeatureCollection, Geometry } from 'geojson';
import type { CameraProduct, Floor, LatLng, PlacedCamera, Project } from '../types';
import { analyticsRange, type AnalyticsResult } from './analytics';
import { productFor } from '../data/catalog';
import { cameraOptics, doriLevelAt, fractionAbove, ppmAt, DORI_COLOR, PERSON_HEIGHT_M, type CameraOptics } from './optics';
import { columnCorners, coneRing, dest, distM, isObstructed, obstacleSegments, rayWallDistance, sectorRing, toPos, wallShadow } from './geo';
import { channelCamera, channelHidden, channelLabel, channelProduct } from './channels';
import { elevationAt, rayHit, terrainRay, type TerrainRay } from './terrain';
import { coverTargetM } from './blindCover';

type ProjectCtx = Pick<Project, 'analytics'> & Partial<Pick<Project, 'terrain' | 'base' | 'baseLayer'>>;
/** El relieve solo cuenta sobre mapa o satélite: con el plano del cliente o en blanco el suelo es llano. */
export const terrainOn = (p?: ProjectCtx) => !!p && p.base === 'mapa' && p.terrain !== false && (p.baseLayer == null || p.baseLayer === 'mapa' || p.baseLayer === 'satelite');

export interface TerrainInfo {
  /** Altura del suelo al pie de la cámara sobre el nivel del mar (m). */
  groundM: number;
  /** Perfil en el eje de la cámara (relativo al pie). */
  ray: TerrainRay;
  /** Zona ciega y alcance si el suelo fuera llano (para comparar). */
  flatBlindM: number;
  flatFarM: number;
  /** Distancia desde la que una loma tapa a una persona en el eje (si pasa antes del alcance). */
  hiddenFromM?: number;
}

const interpG = (ray: TerrainRay, d: number) => {
  for (let k = 0; k < ray.d.length; k++) if (ray.d[k] >= d) return ray.g[k];
  return ray.g[ray.g.length - 1] ?? 0;
};

/** Ajusta inclinación automática, zona ciega y alcance al relieve real en el eje de la cámara. */
export function terrainOptics(cam: PlacedCamera, o: CameraOptics): { optics: CameraOptics; info: TerrainInfo } | null {
  const g0 = elevationAt(cam.position);
  if (g0 == null) return null;
  const maxM = Math.min(Math.max(o.dori.D, 40) * 1.3, 5000);
  const eye = cam.heightM;
  const ray = terrainRay(cam.position, g0, eye, cam.bearingDeg, maxM);
  if (!ray || !ray.d.length) return null;
  let optics = o;
  if (o.usesTilt) {
    let tilt = o.tiltDeg;
    let tiltMax = o.tiltMaxDeg;
    if (o.tiltAuto || o.tiltLimited) {
      const D = Math.min(o.tiltTargetM ?? o.dori.D, maxM);
      // El borde superior de la imagen tiene que pasar por encima de la cabeza de una persona en TODO el
      // recorrido hasta D (no solo en D): si el terreno baja a lo lejos, el suelo cercano no debe cortar la imagen.
      let dep = Math.atan((eye - interpG(ray, D) - PERSON_HEIGHT_M) / Math.max(D, 1));
      for (let k = 0; k < ray.d.length && ray.d[k] < D; k++) {
        if (ray.d[k] < 3) continue;
        dep = Math.min(dep, Math.atan((eye - ray.g[k] - PERSON_HEIGHT_M) / ray.d[k]));
      }
      tiltMax = Math.max(-30, Math.min(89, (dep * 180) / Math.PI + o.vfovDeg / 2));
      tilt = o.tiltAuto ? tiltMax : Math.min(o.tiltDeg, Math.max(tiltMax, 0));
    }
    const lower = tilt + o.vfovDeg / 2;
    const blindM = lower >= 90 ? 0 : Math.min(rayHit(ray, eye, lower), maxM);
    const farM = rayHit(ray, eye, tilt - o.vfovDeg / 2);
    optics = { ...o, tiltDeg: tilt, tiltMaxDeg: tiltMax, blindM, farM, reachM: Math.min(o.dori.D, farM) };
  }
  const k = ray.visible.findIndex((v, i) => !v && ray.d[i] > optics.blindM && ray.d[i] < optics.reachM);
  return {
    optics,
    info: { groundM: g0, ray, flatBlindM: o.blindM, flatFarM: o.farM, hiddenFromM: k >= 0 ? ray.d[k] : undefined },
  };
}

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
  /** Relieve del terreno (si el proyecto lo usa y ya está descargado). */
  terrain: TerrainInfo | null;
}

/**
 * Cámara del ángulo ciego: su inclinación se recalcula con la zona ciega real de la principal (con relieve)
 * para que el borde superior de su imagen llegue un poco más allá.
 */
function coverCamera(cam: PlacedCamera, product: CameraProduct, floor: Floor, project?: ProjectCtx): PlacedCamera {
  const parent = floor.devices.find((d) => d.id === cam.parentId);
  const ps = parent && !parent.parentId ? cameraState(parent, floor, project) : null;
  if (!ps) return cam;
  const need = coverTargetM(ps.optics.blindM);
  const vfov = cameraOptics(product, { ...cam, tiltAuto: false, tiltDeg: 0 }).vfovDeg;
  let drop = cam.heightM;
  if (ps.terrain) {
    const ray = terrainRay(cam.position, ps.terrain.groundM, cam.heightM, cam.bearingDeg, need * 1.05 + 2);
    if (ray) drop = cam.heightM - interpG(ray, need);
  }
  const upper = (Math.atan(Math.max(drop, 0.1) / need) * 180) / Math.PI;
  const tiltDeg = upper + vfov >= 90 ? 90 - vfov / 2 : upper + vfov / 2;
  return { ...cam, tiltAuto: false, tiltDeg };
}

export interface ChannelState {
  index: number;
  label: string;
  st: CameraState;
  hidden: boolean;
}

/** Canales extra de una cámara de 2 canales, como cámaras virtuales en el mismo poste. */
export function channelStates(main: CameraState, floor: Floor, project?: ProjectCtx): ChannelState[] {
  const p = main.product;
  // La térmica del ángulo ciego solo aporta su canal térmico (su canal visible no se dibuja)
  if (!p.channels?.length || main.cam.parentId) return [];
  return p.channels.map((_, i) => {
    const cp = channelProduct(p, i);
    const cc = channelCamera(main.cam, p, i, main.optics.tiltDeg);
    return { index: i, label: channelLabel(p, i), st: cameraState(cc, floor, project, cp)!, hidden: channelHidden(main.cam, p, i) };
  });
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
    for (const w of obstacleSegments(floor.walls)) {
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

export function cameraState(cam0: PlacedCamera, floor: Floor, project?: ProjectCtx, productOverride?: CameraProduct): CameraState | null {
  const product = productOverride ?? productFor(cam0);
  if (!product) return null;
  const cam = cam0.parentId ? coverCamera(cam0, product, floor, project) : cam0;
  let optics = cameraOptics(product, cam);
  let tr = terrainOn(project) ? terrainOptics(cam, optics) : null;
  if (tr) optics = tr.optics;
  let analytics = productOverride ? null : analyticsRange(cam, product, optics, project);
  // Térmica con analítica e inclinación automática: se apunta al alcance de la analítica (no al de Johnson)
  if (analytics && optics.usesTilt && optics.tiltAuto && analytics.rangeM < optics.dori.D - 0.5) {
    optics = cameraOptics(product, cam, analytics.rangeM);
    tr = terrainOn(project) ? terrainOptics(cam, optics) : null;
    if (tr) optics = tr.optics;
    analytics = analyticsRange(cam, product, optics, project);
  }
  const targetDistM = cam.targetDistanceM ?? Math.max(1, Math.min(optics.dori.R, optics.reachM) * 1.2);
  const targetBearing = cam.targetBearingDeg ?? cam.bearingDeg;
  const targetPos = dest(cam.position, targetDistM, targetBearing);
  const off = Math.abs((((targetBearing - cam.bearingDeg) % 360) + 540) % 360 - 180);
  const inFov = off <= optics.hfovDeg / 2 + 0.01 && targetDistM >= optics.blindM && targetDistM <= Math.max(optics.farM, 0);
  const obstructed = isObstructed(cam.position, targetPos, obstacleSegments(floor.walls));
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
    analytics,
    terrain: tr?.info ?? null,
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
  project?: ProjectCtx;
  selectedId?: string | null;
  /** Lente seleccionada de la cámara seleccionada (índice del canal extra). */
  selectedCh?: number | null;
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
  const channels: CameraState[] = [];
  const chFill: Feature[] = [];
  const chEdge: Feature[] = [];

  const drawCone = (st: CameraState, dim: number, highlighted: boolean, extra: Record<string, unknown>) => {
    const { cam, optics: op } = st;
    const props = { cam: extra.owner ?? cam.id, ...extra };
    const opacity = (highlighted ? 0.42 : 0.3) * dim;
    // Canal extra (visible de una bi-espectro, panorámica de un tándem…): sin bandas DORI, para no
    // confundirlo con el canal principal. Relleno suave y contorno discontinuo verde.
    if (extra.ch != null && !extra.full) {
      const lo = o.ciega ? op.blindM : 0;
      if (st.shownM - lo > 0.05) chFill.push(poly(coneRing(cam.position, lo, st.shownM, cam.bearingDeg, op.hfovDeg), { ...props, opacity: dim }));
      chEdge.push(line(coneRing(cam.position, 0, st.shownM, cam.bearingDeg, op.hfovDeg), { ...props, opacity: dim }));
      return;
    }
    const reach = st.shownM;
    const b = cam.bearingDeg;
    const h = op.hfovDeg;

    // PTZ: círculo de 360° con el alcance del IR (o, sin dato, la detección a zoom máximo) y el haz con el zoom actual
    if ((st.product.category === 'ptz' || st.product.form === 'ptz') && extra.ch == null) {
      // Si se ha acortado el haz con el tirador, el círculo se reduce con él
      const ringM = cam.displayRange ? st.shownM : st.product.irM ?? op.dori.D;
      ptzRing.push(poly(sectorRing(cam.position, 0, ringM, 0, 360, 96), { ...props, opacity: dim, radius: ringM }));
    }

    if (o.dori) {
      const edges: [number, number, string][] = [
        [op.dori.O, op.dori.D, DORI_COLOR.D],
        [op.dori.R, op.dori.O, DORI_COLOR.O],
        [op.dori.I, op.dori.R, DORI_COLOR.R],
        [0, op.dori.I, DORI_COLOR.I],
      ];
      for (const [r0, r1, color] of edges) {
        const a0 = Math.max(r0, o.ciega ? op.blindM : 0);
        const z = Math.min(r1, reach);
        if (z - a0 > 0.05) bands.push(poly(coneRing(cam.position, a0, z, b, h), { ...props, color, opacity }));
      }
    }
    outlines.push(line(coneRing(cam.position, 0, reach, b, h), { ...props, opacity: dim, selected: highlighted, sub: extra.ch != null && !extra.full }));
    if (op.reachM < op.dori.D - 0.5 && reach >= op.reachM - 0.01) {
      // Alcance de detección que la inclinación no deja aprovechar: contorno discontinuo
      const arc = sectorRing(cam.position, op.dori.D, op.dori.D + 0.001, b - h / 2, b + h / 2).slice(0, -1);
      clipped.push(line(arc.slice(0, Math.floor(arc.length / 2)), { ...props, opacity: dim }));
    }

    if (o.ciega && op.blindM > 0.05) blind.push(poly(coneRing(cam.position, 0, Math.min(op.blindM, reach), b, h), { ...props, opacity: dim }));

    if (o.ir && op.irM && extra.ch == null) {
      const arc = sectorRing(cam.position, op.irM, op.irM + 0.001, b - h / 2, b + h / 2).slice(0, -1);
      const half = Math.floor(arc.length / 2);
      ir.push(line(arc.slice(0, half), { ...props, opacity: dim }));
    }

    if (o.sombras && floor.walls.length) {
      const cone = coneRing(cam.position, 0, reach, b, h);
      for (const w of obstacleSegments(floor.walls)) {
        const sh = wallShadow(cam.position, w, reach, cone);
        if (sh) shadows.push({ ...sh, properties: { ...props, opacity: dim } } as Feature);
      }
    }
    if (o.sombras && st.terrain) terrainShadows(st, props, dim);
  };

  /** Zonas del haz que tapa el relieve (una persona de 1,8 m no se ve): se muestrean 12 rayos. */
  const terrainShadows = (st: CameraState, props: Record<string, unknown>, dim: number) => {
    const { cam, optics: op, terrain } = st;
    if (!terrain) return;
    const N = 12;
    const step = op.hfovDeg / N;
    for (let j = 0; j < N; j++) {
      const a = cam.bearingDeg - op.hfovDeg / 2 + step * (j + 0.5);
      const ray = terrainRay(cam.position, terrain.groundM, cam.heightM, a, st.shownM);
      if (!ray) return;
      let start = -1;
      for (let k = 0; k <= ray.d.length; k++) {
        const hid = k < ray.d.length && !ray.visible[k] && ray.d[k] >= op.blindM;
        if (hid && start < 0) start = k;
        if (!hid && start >= 0) {
          const d0 = ray.d[start];
          const d1 = k < ray.d.length ? ray.d[k] : st.shownM;
          if (d1 - d0 > 1) shadows.push(poly(sectorRing(cam.position, d0, d1, a - step / 2, a + step / 2, 3), { ...props, opacity: dim, relieve: true }));
          start = -1;
        }
      }
    }
  };

  for (const cam of floor.devices) {
    const st = cameraState(cam, floor, o.project);
    if (!st) continue;
    states.push(st);
    const focus = o.focusId ?? null;
    const sel = o.selectedId;
    const isSel = sel === cam.id || (!!cam.parentId && sel === cam.parentId);
    const dim = focus ? (focus === cam.id || focus === cam.parentId ? 1 : 0.25) : sel && !isSel ? 0.7 : 1;
    const chSel = sel === cam.id ? o.selectedCh ?? null : null;
    drawCone(st, dim, (isSel && chSel == null) || focus === cam.id, {});

    for (const ch of channelStates(st, floor, o.project)) {
      if (ch.hidden) continue;
      channels.push(ch.st);
      // Lentes que se orientan por separado (multidireccionales, fija de un tándem…): haz completo con DORI.
      // Las que van unidas al canal 1 (visible de una bi-espectro) solo con contorno, para no taparlo.
      const spec = st.product.channels![ch.index];
      const full = !spec.linked;
      drawCone(ch.st, dim, (isSel && chSel === ch.index) || focus === cam.id, { owner: cam.id, ch: ch.index, ...(full ? { full: true } : {}) });
    }

    const reach = st.shownM;
    const { optics: op } = st;
    const b = cam.bearingDeg;
    const h = op.hfovDeg;
    const aR = st.analytics ? Math.min(st.analytics.reachM, reach) : 0;
    if (o.analitica !== false && st.analytics && aR > op.blindM + 0.5) {
      const a0 = o.ciega ? op.blindM : 0;
      analytics.push(poly(coneRing(cam.position, a0, aR, b, h), { cam: cam.id, opacity: 0.28 * dim }));
      const arc = sectorRing(cam.position, aR, aR + 0.001, b - h / 2, b + h / 2).slice(0, -1);
      analyticsEdge.push(line(arc.slice(0, Math.floor(arc.length / 2)), { cam: cam.id, opacity: dim }));
    }

    if (sel === cam.id || focus === cam.id) {
      targets.push(line([toPos(cam.position), toPos(st.targetPos)], { obstructed: st.obstructed }));
    }
  }

  const walls = fc(
    floor.walls.map((w) =>
      w.kind === 'columna'
        ? poly([...columnCorners(w), columnCorners(w)[0]].map(toPos), { id: w.id, kind: w.kind, selected: o.selectedId === w.id })
        : line([toPos(w.a), toPos(w.b)], { id: w.id, kind: w.kind, selected: o.selectedId === w.id }),
    ).concat(
      // Punto en el centro de cada columna: se ve aunque con poco zoom mida 1-2 px
      floor.walls.filter((w) => w.kind === 'columna').map((w) => ({
        type: 'Feature', properties: { id: w.id, kind: w.kind, selected: o.selectedId === w.id },
        geometry: { type: 'Point', coordinates: toPos({ lat: (w.a.lat + w.b.lat) / 2, lng: (w.a.lng + w.b.lng) / 2 }) },
      }) as Feature),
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
    channels,
    chFill: fc(chFill),
    chEdge: fc(chEdge),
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
export function sceneBounds(states: CameraState[], ids?: string[], extra: LatLng[] = []): [[number, number], [number, number]] | null {
  const pts: LatLng[] = [...extra];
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
