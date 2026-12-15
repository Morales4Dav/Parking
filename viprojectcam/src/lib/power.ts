import type { CameraProduct, LatLng, PlacedCamera } from '../types';
import { SOLAR_KITS, solarKit, type SolarKit } from '../data/solar';

/**
 * Consumo de una cámara y dimensionado de un kit solar (panel + batería).
 *
 * La ficha da casi siempre el consumo MÁXIMO (IR a tope, procesado al máximo). El kit se calcula con
 * el consumo MEDIO, que de noche es mayor porque la parte visible enciende el infrarrojo:
 *  - Si la ficha da el consumo sin IR (día) o el medio de 24 h, se usa tal cual.
 *  - Si solo da el máximo, se aplican estos factores (día / noche):
 */
export const POWER_FACTORS = {
  visibleIR: { day: 0.5, night: 0.8, label: 'Visible con IR' },
  visible: { day: 0.5, night: 0.55, label: 'Visible sin IR' },
  termica: { day: 0.6, night: 0.6, label: 'Térmica (solo sensor térmico)' },
  biespectro: { day: 0.55, night: 0.8, label: 'Biespectro' },
  ptz: { day: 0.35, night: 0.5, label: 'PTZ' },
} as const;
export type PowerKind = keyof typeof POWER_FACTORS;

/** Pérdidas de conversión y cable (12 V → cámara). */
export const DC_EFFICIENCY = 0.9;
/** Pérdidas del sistema solar (temperatura, suciedad, orientación, regulador). */
export const SOLAR_LOSSES = 0.75;
/** Días mínimos sin sol que debe aguantar la batería (desde el 100 %). */
export const MIN_AUTONOMY_DAYS = 3;
/** Inyector PoE desde 12 V: rendimiento y consumo propio. */
const POE_INJ_EFF = 0.85;
const POE_INJ_W = 1;

export function powerKind(p: CameraProduct): PowerKind {
  if (p.form === 'ptz' || p.category === 'ptz') return 'ptz';
  if (p.category === 'termica') return (p.channels ?? []).some((c) => c.kind === 'visible') ? 'biespectro' : 'termica';
  return p.irM && p.irM > 0 ? 'visibleIR' : 'visible';
}

export interface CameraPower {
  dayW: number;
  nightW: number;
  maxW?: number;
  /** De dónde sale: ficha (día/noche reales), ficha máx. + factores, V × A + factores, el usuario o nada. */
  src: 'ficha' | 'estimado' | 'va' | 'usuario' | 'sin';
  kind: PowerKind;
  text?: string;
}

/** Consumo medio de día y de noche de una cámara (sin pérdidas). */
export function cameraPower(p: CameraProduct, cam?: Pick<PlacedCamera, 'power'>): CameraPower {
  const kind = powerKind(p);
  const f = POWER_FACTORS[kind];
  const pw = p.power;
  const maxW = pw?.maxW;
  if (cam?.power?.dayW != null && cam.power.nightW != null) return { dayW: cam.power.dayW, nightW: cam.power.nightW, maxW, src: 'usuario', kind, text: pw?.text };
  if (!pw) return { dayW: 0, nightW: 0, src: 'sin', kind };
  const ir = kind === 'visibleIR' || kind === 'biespectro';
  const r = (x: number) => Math.round(x * 10) / 10;
  if (pw.avgW) return { dayW: pw.avgW, nightW: pw.avgW, maxW, src: 'ficha', kind, text: pw.text };
  if (pw.dayW && maxW) return { dayW: pw.dayW, nightW: r(Math.max(pw.dayW, ir ? pw.dayW + (maxW - pw.dayW) * 0.8 : pw.dayW)), maxW, src: 'ficha', kind, text: pw.text };
  if (pw.dayW) return { dayW: pw.dayW, nightW: r(ir ? (pw.dayW * f.night) / f.day : pw.dayW), maxW, src: 'ficha', kind, text: pw.text };
  if (maxW) return { dayW: r(maxW * f.day), nightW: r(maxW * f.night), maxW, src: pw.src === 'va' ? 'va' : 'estimado', kind, text: pw.text };
  return { dayW: 0, nightW: 0, src: 'sin', kind, text: pw.text };
}

const rad = (d: number) => (d * Math.PI) / 180;

/** Horas de luz del día más corto del año (solsticio de invierno del hemisferio de la latitud). */
export function worstDayHours(lat: number): number {
  const phi = rad(Math.min(Math.abs(lat), 66));
  const decl = rad(-23.44);
  const c = (Math.sin(rad(-0.833)) - Math.sin(phi) * Math.sin(decl)) / (Math.cos(phi) * Math.cos(decl));
  return (2 * Math.acos(Math.max(-1, Math.min(1, c))) * 180) / Math.PI / 15;
}

/**
 * Horas de sol pico (kWh/m²·día sobre panel inclinado) del peor mes, aproximadas por latitud
 * (valores típicos de PVGIS para Europa con el panel orientado al sur e inclinado).
 */
export function worstSunHours(lat: number): number {
  const T: [number, number][] = [[0, 4.5], [30, 4], [35, 3.2], [40, 2.6], [45, 2], [50, 1.3], [55, 0.9], [60, 0.5], [90, 0.2]];
  const a = Math.abs(lat);
  for (let i = 1; i < T.length; i++) {
    if (a <= T[i][0]) {
      const [x0, y0] = T[i - 1];
      const [x1, y1] = T[i];
      return y0 + ((y1 - y0) * (a - x0)) / (x1 - x0);
    }
  }
  return 0.2;
}

export interface SolarSizing {
  dayH: number;
  nightH: number;
  sunH: number;
  /** Consumo diario (Wh) con pérdidas, inyector PoE y consumo propio del kit. */
  dailyWh: number;
  /** Consumo medio (W) de día y de noche de todo lo que cuelga del kit. */
  dayW: number;
  nightW: number;
  peakW: number;
  needsPoeInjector: boolean;
  needs24V: boolean;
  kits: KitFit[];
  recommended?: KitFit;
  chosen?: KitFit;
}

export interface KitFit {
  kit: SolarKit;
  autonomyDays: number;
  /** Energía diaria que recupera el panel en el peor mes (Wh). */
  panelWh: number;
  panelOk: boolean;
  voltageOk: boolean;
  powerOk: boolean;
  ok: boolean;
  reason?: string;
}

/**
 * Dimensiona el kit para una cámara (y las que cuelgan de ella en el mismo poste).
 * `loads` = consumos medios ya calculados; `products` = sus productos (tensión y máximos).
 */
export function solarSizing(at: LatLng, loads: { power: CameraPower; product: CameraProduct }[], kitId?: string): SolarSizing {
  const dayH = worstDayHours(at.lat);
  const nightH = 24 - dayH;
  const sunH = worstSunHours(at.lat);
  const dayW = loads.reduce((s, l) => s + l.power.dayW, 0);
  const nightW = loads.reduce((s, l) => s + l.power.nightW, 0);
  const peakW = loads.reduce((s, l) => s + (l.power.maxW ?? l.power.nightW * 1.25), 0);
  const needsPoeInjector = loads.some((l) => l.product.power?.poeOnly);
  const needs24V = loads.some((l) => l.product.power?.dc24 && !l.product.power?.dc12);
  const inj = needsPoeInjector ? 1 / POE_INJ_EFF : 1;
  const base = ((dayW * dayH + nightW * nightH) / DC_EFFICIENCY) * inj + (needsPoeInjector ? POE_INJ_W * 24 : 0);
  const kits = SOLAR_KITS.map((kit): KitFit => {
    const dailyWh = base + (kit.selfW ?? 0) * 24;
    const autonomyDays = dailyWh > 0 ? kit.usableWh / dailyWh : 0;
    const panelWh = kit.panelW * sunH * SOLAR_LOSSES;
    const panelOk = panelWh >= dailyWh;
    const voltageOk = !needs24V || kit.outV.includes(24);
    const maxOut = needs24V ? kit.maxOut24W ?? kit.maxOutW : kit.maxOutW;
    const powerOk = peakW * (needsPoeInjector ? inj : 1) <= maxOut;
    const ok = voltageOk && powerOk && panelOk && autonomyDays >= MIN_AUTONOMY_DAYS;
    const reason = !voltageOk ? 'No da 24 V' : !powerOk ? `Su salida (${maxOut} W) no llega al consumo máximo` : autonomyDays < MIN_AUTONOMY_DAYS ? `Menos de ${MIN_AUTONOMY_DAYS} días sin sol` : !panelOk ? 'El panel no recupera el consumo diario en invierno' : undefined;
    return { kit, autonomyDays, panelWh, panelOk, voltageOk, powerOk, ok, reason };
  });
  const dailyWh = base;
  const recommended = dailyWh > 0 ? kits.find((k) => k.ok) : undefined;
  const chosen = (kitId && kits.find((k) => k.kit.id === kitId)) || recommended;
  return { dayH, nightH, sunH, dailyWh, dayW, nightW, peakW, needsPoeInjector, needs24V, kits, recommended, chosen };
}

export { solarKit };
