import type { CameraProduct, DORI, PlacedCamera, Source } from '../types';

/** Umbrales EN 62676-4 en px/m. */
export const DORI_PPM: DORI = { I: 250, R: 125, O: 62.5, D: 25 };
export const DORI_LABEL: Record<keyof DORI, string> = {
  I: 'Identificación',
  R: 'Reconocimiento',
  O: 'Observación',
  D: 'Detección',
};
export const DORI_COLOR: Record<keyof DORI, string> = {
  I: '#16a34a',
  R: '#2563eb',
  O: '#eab308',
  D: '#f97316',
};
export const DORI_ORDER: (keyof DORI)[] = ['I', 'R', 'O', 'D'];

export const PERSON_HEIGHT_M = 1.8;
export const VEHICLE_HEIGHT_M = 1.5;
export const PLATE_WIDTH_M = 0.52;
/** Factor de noche (IR): pérdida de nitidez de noche. Supuesto inicial, A VALIDAR con pruebas. */
export const NIGHT_FACTOR = 0.7;
/** Alcance de noche = mín(DORI día × factor, alcance IR). */
export const nightRange = (dayM: number, irM?: number) => Math.min(dayM * NIGHT_FACTOR, irM ?? Infinity);

const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Anchura de la escena a distancia d (m). */
export const sceneWidth = (d: number, hfovDeg: number) => 2 * d * Math.tan(rad(hfovDeg) / 2);

/** Densidad de píxeles a distancia d (px/m). */
export const ppmAt = (d: number, pxH: number, hfovDeg: number) =>
  d <= 0 ? Infinity : pxH / sceneWidth(d, hfovDeg);

/** Distancia a la que se alcanza un umbral de px/m. */
export const distanceForPpm = (pxH: number, hfovDeg: number, ppm: number) =>
  pxH / (2 * Math.tan(rad(hfovDeg) / 2) * ppm);

export const computeDori = (pxH: number, hfovDeg: number): DORI => ({
  I: distanceForPpm(pxH, hfovDeg, DORI_PPM.I),
  R: distanceForPpm(pxH, hfovDeg, DORI_PPM.R),
  O: distanceForPpm(pxH, hfovDeg, DORI_PPM.O),
  D: distanceForPpm(pxH, hfovDeg, DORI_PPM.D),
});

/** Anchura aproximada de sensor (mm) por formato. */
export const SENSOR_WIDTH_MM: Record<string, number> = {
  '1/4"': 3.6,
  '1/3"': 4.8,
  '1/2.9"': 4.96,
  '1/2.8"': 5.1,
  '1/2.7"': 5.3,
  '1/2.5"': 5.76,
  '1/2"': 6.4,
  '1/2.3"': 6.17,
  '1/1.8"': 7.2,
  '1/1.2"': 10.67,
  '1"': 12.8,
  '2/3"': 8.8,
};

/** Ancho de sensor de un producto: explícito, por tamaño de píxel o por formato nominal. */
export function sensorWidthOf(p: CameraProduct): { mm: number; source: Source } | null {
  if (p.sensorWidthMm) return { mm: p.sensorWidthMm, source: 'ficha' };
  if (p.pixelPitchUm) return { mm: (p.resolution.w * p.pixelPitchUm) / 1000, source: 'ficha' };
  const m = p.sensor.match(/1\/\d+(?:[.,]\d+)?"|2\/3"/);
  const w = m ? SENSOR_WIDTH_MM[m[0].replace(',', '.')] : undefined;
  return w ? { mm: w, source: 'regla' } : null;
}

/**
 * DORI con lente + sensor + resolución (sin usar el HFOV real):
 * distancia = f · pxH / (anchoSensor · umbral). Es como calculan los fabricantes
 * (p. ej. DS-2CD2143G2-I 4 mm, sensor 2688 px × 2,0 µm → D 80 / O 32 / R 16 / I 8 m, igual que su ficha).
 */
export function doriFromSensor(focalMm: number, pxH: number, sensorWidthMm: number): DORI {
  const d = (ppm: number) => (focalMm * pxH) / (sensorWidthMm * ppm);
  return { I: d(DORI_PPM.I), R: d(DORI_PPM.R), O: d(DORI_PPM.O), D: d(DORI_PPM.D) };
}

export const hfovFromSensor = (sensorWidthMm: number, focalMm: number) =>
  deg(2 * Math.atan(sensorWidthMm / (2 * focalMm)));

/**
 * HFOV a una focal dada. Si la ficha trae HFOV en focal mín. y máx., se interpola la
 * "anchura efectiva" del sensor (w = 2·f·tan(HFOV/2)) para respetar ambos extremos
 * (incluye la distorsión de la gran angular). Si no, fórmula del sensor.
 */
export function hfovAtFocal(p: CameraProduct, focalMm: number): number {
  const { minMm, maxMm } = p.lens;
  if (maxMm <= minMm || Math.abs(focalMm - minMm) < 1e-6) return p.hfovDeg.atMin;
  if (p.hfovDeg.atMax != null) {
    if (Math.abs(focalMm - maxMm) < 1e-6) return p.hfovDeg.atMax;
    const wMin = 2 * minMm * Math.tan(rad(p.hfovDeg.atMin) / 2);
    const wMax = 2 * maxMm * Math.tan(rad(p.hfovDeg.atMax) / 2);
    const t = (focalMm - minMm) / (maxMm - minMm);
    const w = wMin + (wMax - wMin) * t;
    return hfovFromSensor(w, focalMm);
  }
  const sw = SENSOR_WIDTH_MM[p.sensor] ?? 4.8;
  return hfovFromSensor(sw, focalMm);
}

/** Focal que da un HFOV (inversa de hfovAtFocal), dentro del rango de la lente. */
export function focalForHfov(p: CameraProduct, hfovDeg: number): number {
  const { minMm, maxMm } = p.lens;
  if (maxMm <= minMm) return minMm;
  let lo = minMm;
  let hi = maxMm;
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    if (hfovAtFocal(p, mid) > hfovDeg) lo = mid;
    else hi = mid;
  }
  return clamp((lo + hi) / 2, minMm, maxMm);
}

/**
 * Regla de lentes Visiotech cuando la ficha no da la focal:
 * fija → 2,8 mm; varifocal → 2,8–12 mm; TVT/Safire serie 386 → 3,6 mm;
 * cualquier otra focal viene escrita en la referencia, p. ej. "(4MM)" o "(8-32MM)".
 */
export function lensFromReference(
  ref: string,
  opts: { brand?: string; manufacturerRef?: string; varifocal?: boolean } = {},
): { type: 'fija' | 'varifocal'; minMm: number; maxMm: number; source: Source } {
  const m = ref.toUpperCase().match(/\((\d+(?:[.,]\d+)?)(?:\s*-\s*(\d+(?:[.,]\d+)?))?\s*MM\)/);
  if (m) {
    const a = parseFloat(m[1].replace(',', '.'));
    const b = m[2] ? parseFloat(m[2].replace(',', '.')) : a;
    return { type: b > a ? 'varifocal' : 'fija', minMm: a, maxMm: b, source: 'ficha' };
  }
  const isTvt = /safire|tvt/i.test(opts.brand ?? '');
  const refs = `${ref} ${opts.manufacturerRef ?? ''}`;
  if (isTvt && /(^|[^\d])386/.test(refs)) return { type: 'fija', minMm: 3.6, maxMm: 3.6, source: 'regla' };
  const vari = opts.varifocal ?? /-(I?Z|IZS|IZHS\w*|VF)\b|VARIFOCAL/i.test(ref);
  if (vari) return { type: 'varifocal', minMm: 2.8, maxMm: 12, source: 'regla' };
  return { type: 'fija', minMm: 2.8, maxMm: 2.8, source: 'regla' };
}

/** VFOV: de ficha si existe; si no, aproximación HFOV · pxV/pxH (sección 6.3). */
/** Ángulo a una focal intermedia interpolando el «tamaño efectivo» 2·f·tan(θ/2) entre focal mín. y máx. */
function fovBetween(minMm: number, maxMm: number, atMin: number, atMax: number, f: number) {
  const a = 2 * minMm * Math.tan(rad(atMin) / 2);
  const b = 2 * maxMm * Math.tan(rad(atMax) / 2);
  const t = (f - minMm) / (maxMm - minMm);
  return hfovFromSensor(a + (b - a) * t, f);
}

export function vfovFor(p: CameraProduct, hfovDeg: number, focalMm = p.lens.minMm): { deg: number; source: Source } {
  const v = p.vfovDeg;
  const { minMm, maxMm } = p.lens;
  if (v?.atMin != null) {
    if (maxMm <= minMm || Math.abs(focalMm - minMm) < 1e-6) return { deg: v.atMin, source: 'ficha' };
    if (v.atMax != null) {
      if (Math.abs(focalMm - maxMm) < 1e-6) return { deg: v.atMax, source: 'ficha' };
      return { deg: fovBetween(minMm, maxMm, v.atMin, v.atMax, focalMm), source: 'calculado' };
    }
  }
  const { w, h } = p.thermal && p.category === 'termica' ? p.thermal : p.resolution;
  return { deg: hfovDeg * (h / w), source: 'calculado' };
}

/**
 * Inclinación automática: apunta la cámara para que el borde superior de la imagen pase por la cabeza
 * de una persona (1,8 m) a la distancia de detección. Así se aprovecha todo el alcance sin ver de más cielo.
 */
/** Inclinación como se muestra: 0° horizontal, negativo hacia abajo («−5°»). */
export const tiltText = (deg: number, f: (n: number) => string) => `${deg > 0.05 ? '−' : deg < -0.05 ? '+' : ''}${f(Math.abs(deg))}°`;

/** Rango del deslizador de inclinación (en grados mostrados, ≤ 0): de la horizontal a la máxima útil. */
export function tiltSlider(o: { tiltDeg: number; tiltMaxDeg: number; tiltLimited: boolean }) {
  const max = Math.max(0, o.tiltLimited ? o.tiltMaxDeg : Math.max(o.tiltMaxDeg, o.tiltDeg));
  const min = -Math.floor(max * 2) / 2;
  return { min, value: Math.max(min, Math.min(0, -Math.round(o.tiltDeg * 2) / 2)), toTilt: (v: number) => Math.min(Math.max(0, -v), o.tiltMaxDeg) };
}

export function autoTiltDeg(heightM: number, vfovDeg: number, targetM: number) {
  const up = Math.atan(Math.max(0, heightM - PERSON_HEIGHT_M) / Math.max(targetM, 1));
  return clamp((up * 180) / Math.PI + vfovDeg / 2, 0, 89);
}

/**
 * Zona ciega y alcance máximo por inclinación (vista lateral).
 * α = inclinación bajo la horizontal, β = VFOV, h = altura.
 */
export function blindZone(heightM: number, tiltDeg: number, vfovDeg: number) {
  const lower = tiltDeg + vfovDeg / 2;
  const upper = tiltDeg - vfovDeg / 2;
  const blindM = lower >= 90 ? 0 : heightM / Math.tan(rad(lower));
  const farM = upper <= 0 ? Infinity : heightM / Math.tan(rad(upper));
  return { blindM: Math.max(0, blindM), farM, lowerRayDeg: lower, upperRayDeg: upper };
}

/**
 * Fracción de la altura de la imagen que queda POR ENCIMA de una línea a `elevDeg` sobre la horizontal
 * (0 = horizonte de una superficie horizontal). Cámara estenopeica: un rayo a θ del eje óptico cae en
 * y = tan θ / tan(VFOV/2). Con inclinación α hacia abajo, el horizonte está a α + elev por encima del eje.
 */
export function fractionAbove(tiltDeg: number, vfovDeg: number, elevDeg = 0): number {
  const half = rad(vfovDeg / 2);
  const theta = rad(tiltDeg + elevDeg);
  if (theta >= half) return 0;
  if (theta <= -half) return 1;
  return (1 - Math.tan(theta) / Math.tan(half)) / 2;
}

export interface CameraOptics {
  focalMm: number;
  hfovDeg: number;
  hfovSource: Source;
  vfovDeg: number;
  pxH: number;
  /** Bandas DORI en metros (para térmicas: Johnson persona, D=det, R=rec, I=ide). */
  dori: DORI;
  doriSource: Source;
  irM?: number;
  blindM: number;
  /** Alcance máximo en el suelo limitado por la inclinación (Infinity si llega al horizonte). */
  farM: number;
  /** Radio a dibujar = min(D, farM). */
  reachM: number;
  usesTilt: boolean;
  /** Inclinación efectiva (la automática o la que haya puesto el usuario). */
  tiltDeg: number;
  tiltAuto: boolean;
  /** Inclinación máxima útil: más abajo, el borde superior de la imagen ya no llega a la distancia de detección. */
  tiltMaxDeg: number;
  /** La inclinación fija no puede pasar de la máxima útil (cámaras nuevas). */
  tiltLimited: boolean;
  /** Distancia a la que apunta la inclinación automática si no es la de detección (p. ej. la de la analítica). */
  tiltTargetM?: number;
  isThermal: boolean;
  lensSource: Source;
}

/** `tiltTargetM`: distancia a la que apunta la inclinación automática (por defecto, la de detección). */
export function cameraOptics(p: CameraProduct, cam: PlacedCamera, tiltTargetM?: number): CameraOptics {
  const { minMm, maxMm } = p.lens;
  const focal = clamp(cam.focalMm ?? minMm, minMm, maxMm);
  const atMin = Math.abs(focal - minMm) < 1e-6;
  const atMax = maxMm > minMm && Math.abs(focal - maxMm) < 1e-6;
  const isThermal = p.category === 'termica' && !!p.thermal;
  const usesTilt = p.category !== 'ptz';

  let hfov = cam.hfovOverrideDeg ?? hfovAtFocal(p, focal);
  let hfovSource: Source = cam.hfovOverrideDeg != null ? 'calculado' : p.sources.hfov ?? 'ficha';
  if (!atMin && !atMax && cam.hfovOverrideDeg == null) hfovSource = 'calculado';

  const pxH0 = isThermal ? p.thermal!.w : p.resolution.w;

  let dori: DORI;
  let doriSource: Source;
  if (isThermal) {
    const j = p.thermal!.johnson;
    dori = { D: j.det[0], O: j.det[0], R: j.rec[0], I: j.ide[0] };
    doriSource = 'ficha';
  } else if (p.dori && atMin && cam.hfovOverrideDeg == null) {
    dori = p.dori.atMin;
    doriSource = p.sources.dori ?? 'ficha';
  } else if (p.dori?.atMax && atMax && cam.hfovOverrideDeg == null) {
    dori = p.dori.atMax;
    doriSource = p.sources.dori ?? 'ficha';
  } else if (p.dori?.atMax && cam.hfovOverrideDeg == null) {
    // Focal intermedia con DORI de ficha en los dos extremos: la distancia crece con la focal.
    const t = (focal - minMm) / (maxMm - minMm);
    const a = p.dori.atMin;
    const b = p.dori.atMax;
    dori = { D: a.D + (b.D - a.D) * t, O: a.O + (b.O - a.O) * t, R: a.R + (b.R - a.R) * t, I: a.I + (b.I - a.I) * t };
    doriSource = 'calculado';
  } else {
    const sw = cam.hfovOverrideDeg == null ? sensorWidthOf(p) : null;
    dori = sw ? doriFromSensor(focal, pxH0, sw.mm) : computeDori(pxH0, hfov);
    doriSource = 'calculado';
  }

  const vf = vfovFor(p, hfov, focal);
  let pxH = pxH0;
  if (cam.corridor) {
    // Modo pasillo: la imagen va girada 90°; el ángulo vertical pasa a ser el ancho del haz.
    // La densidad de píxeles (px por grado) no cambia, así que el DORI tampoco.
    const h0 = hfov;
    hfov = vf.deg;
    vf.deg = h0;
    pxH = isThermal ? p.thermal!.h : p.resolution.h;
  }
  const tiltAuto = usesTilt && cam.tiltAuto !== false;
  const tiltMaxDeg = autoTiltDeg(cam.heightM, vf.deg, tiltTargetM ?? dori.D);
  const tiltLimited = !!cam.tiltLimited;
  const fixedTilt = Math.max(0, cam.tiltDeg ?? 0);
  const tiltDeg = !usesTilt ? 0 : tiltAuto ? tiltMaxDeg : tiltLimited ? Math.min(fixedTilt, tiltMaxDeg) : cam.tiltDeg ?? 0;
  let blindM = 0;
  let farM = Infinity;
  if (usesTilt) {
    const bz = blindZone(cam.heightM, tiltDeg, vf.deg);
    blindM = bz.blindM;
    farM = bz.farM;
  }
  return {
    focalMm: focal,
    hfovDeg: hfov,
    hfovSource,
    vfovDeg: vf.deg,
    pxH,
    dori,
    doriSource,
    irM: p.category === 'termica' ? undefined : p.irM, // la térmica no necesita IR (el IR es del canal visible)
    blindM,
    farM,
    reachM: Math.min(dori.D, farM),
    usesTilt,
    tiltDeg,
    tiltAuto,
    tiltMaxDeg,
    tiltLimited,
    tiltTargetM,
    isThermal,
    lensSource: p.sources.lens ?? 'ficha',
  };
}

/** Nivel DORI alcanzado a una distancia, según las bandas (de ficha o calculadas). */
export function doriLevelAt(d: number, dori: DORI): keyof DORI | null {
  for (const k of DORI_ORDER) if (d <= dori[k]) return k;
  return null;
}

/** Desenfoque de la simulación (sección 6.6). */
export const blurFace = (ppm: number) => clamp((250 / ppm - 1) * 2, 0, 12);
export const blurPlate = (ppm: number) => clamp((180 / ppm - 1) * 1.6, 0, 8);

/** Píxeles sobre una matrícula europea (0,52 m). */
export const platePixels = (ppm: number) => ppm * PLATE_WIDTH_M;

const CARDINALS = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
export const normalizeBearing = (b: number) => ((b % 360) + 360) % 360;
export const cardinal = (bearing: number) => CARDINALS[Math.round(normalizeBearing(bearing) / 45) % 8];

export const SOURCE_LABEL: Record<Source, string> = {
  ficha: 'Ficha fabricante',
  regla: 'Regla Visiotech',
  calculado: 'Calculado',
};
