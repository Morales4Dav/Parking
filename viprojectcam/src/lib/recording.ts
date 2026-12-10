import type { CameraProduct, Codec, Project } from '../types';
import { productFor, refOf } from '../data/catalog';
import { NVRS, type Nvr } from '../data/nvr';
import { channelProduct } from './channels';

/**
 * Grabador recomendado y discos para N días de grabación continua.
 * Estimación orientativa: 25 fps, 24 h, escena de actividad media, flujo principal.
 * Un solo grabador (o varios iguales) de la marca elegida graba todas las cámaras del proyecto
 * (las de otras marcas, por ONVIF). Las multilente (térmica bi-espectro, tándem, panorámicas…)
 * ocupan un canal por lente.
 */

/** Bitrate relativo a H.264. Los «smart codec» (+, U-Code) dependen mucho de la escena: valor medio. */
const CODEC_FACTOR: Record<Codec, number> = { 'H.264': 1, 'H.264+': 0.5, 'H.265': 0.55, 'H.265+': 0.3, 'U-Code': 0.3 };
export const DEFAULT_DAYS = 30;
export const DEFAULT_CODEC: Codec = 'H.265';
export const DEFAULT_NVR_BRAND = 'Uniview';

/** Códecs que ofrece cada fabricante en sus grabadores. */
const BRAND_CODECS: Record<string, Codec[]> = {
  Uniview: ['H.264', 'H.265', 'U-Code'],
  Hikvision: ['H.264', 'H.264+', 'H.265', 'H.265+'],
  'Safire Smart': ['H.264', 'H.264+', 'H.265', 'H.265+'],
};
export const codecsFor = (brand: string): Codec[] => BRAND_CODECS[brand] ?? ['H.264', 'H.265', 'H.265+'];
export const CODEC_HINT: Partial<Record<Codec, string>> = {
  'U-Code': 'Códec inteligente de Uniview sobre H.265: ahorra mucho en escenas tranquilas',
  'H.264+': 'Códec inteligente de Hikvision sobre H.264',
  'H.265+': 'Códec inteligente sobre H.265 (H.265+ de Hikvision, Smart de otras marcas)',
};

/** Bitrate H.264 típico (Mbps) por resolución, 25 fps. */
function h264Mbps(mp: number) {
  if (mp <= 1.3) return 2;
  if (mp <= 2.1) return 4;
  if (mp <= 3.2) return 5;
  if (mp <= 4.2) return 6;
  if (mp <= 5.1) return 7;
  if (mp <= 6.5) return 8;
  if (mp <= 8.5) return 12;
  return 16;
}

/** Bitrate estimado de un canal con un códec. */
export function channelMbps(p: CameraProduct, codec: Codec) {
  const mp = p.category === 'termica' && p.thermal ? (p.thermal.w * p.thermal.h) / 1e6 : p.resolution?.mp ?? 4;
  return h264Mbps(mp) * (CODEC_FACTOR[codec] ?? 0.55);
}

/** Códec efectivo del proyecto (el guardado si la marca del grabador lo tiene). */
export function projectCodec(project: Project): Codec {
  const r = project.recording ?? {};
  const codecs = codecsFor(r.brand ?? DEFAULT_NVR_BRAND);
  return r.codec && codecs.includes(r.codec) ? r.codec : codecs.includes(DEFAULT_CODEC) ? DEFAULT_CODEC : codecs[0];
}

/** TB (decimales, como los venden) para guardar `days` días a `mbps`. */
export const storageTB = (mbps: number, days: number) => (mbps * 86400 * days) / 8 / 1e6;

const DISK_TB = [1, 2, 3, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24];
/** Si la ficha no da el máximo por bahía, se asume este. */
export const FALLBACK_BAY_TB = 8;

/** Discos para `tb` en un grabador: el menor número de discos y, con ese número, el disco más pequeño (sin pasar del máximo por bahía). */
export function disksFor(tb: number, nvr: Pick<Nvr, 'hdd' | 'hddMaxTB'>): { n: number; sizeTB: number } | null {
  const bays = nvr.hdd ?? 1;
  const max = nvr.hddMaxTB ?? FALLBACK_BAY_TB;
  const sizes = DISK_TB.filter((s) => s <= max);
  for (let n = 1; n <= bays; n++) {
    const s = sizes.find((x) => x * n >= tb);
    if (s) return { n, sizeTB: s };
  }
  return null;
}

/** Serie del grabador a partir de la referencia («Serie 5» de Uniview, «DS-76xx» de Hikvision…). */
export function seriesOf(n: Pick<Nvr, 'id' | 'brand'>): string {
  const id = n.id.toUpperCase();
  if (n.brand === 'Uniview') {
    if (/^UV-NVR-\d/.test(id)) return 'Uniarch';
    const m = id.match(/NVR(\d)\d\d/);
    return m ? `Serie ${m[1]}` : 'Otras';
  }
  if (n.brand === 'Hikvision') {
    const m = id.match(/^DS-(\d{2})/);
    return m ? `DS-${m[1]}xx` : 'Otras';
  }
  const m = id.match(/NVR-?(\d)/) ?? id.match(/MS-N(\d)/);
  return m ? `Serie ${m[1]}` : 'Única';
}
/** Serie que se recomienda por defecto en cada marca (si existe). */
const DEFAULT_SERIES: Record<string, string> = { Uniview: 'Serie 5' };
export const ANY_SERIES = '';

const active = (n: Nvr) => !n.status || n.status === 'Normal';
export const nvrBrands = (list: Nvr[] = NVRS) => {
  const b = [...new Set(list.filter(active).map((n) => n.brand))].sort((x, y) => x.localeCompare(y));
  return b.includes(DEFAULT_NVR_BRAND) ? [DEFAULT_NVR_BRAND, ...b.filter((x) => x !== DEFAULT_NVR_BRAND)] : b;
};
export const seriesFor = (brand: string, list: Nvr[] = NVRS) =>
  [...new Set(list.filter((n) => n.brand === brand && active(n)).map(seriesOf))].sort((a, b) => a.localeCompare(b, 'es', { numeric: true }));
export const defaultSeries = (brand: string, list: Nvr[] = NVRS) => {
  const s = DEFAULT_SERIES[brand];
  return s && seriesFor(brand, list).includes(s) ? s : ANY_SERIES;
};

export interface CamChannels { label: string; ref: string; channels: number; mbps: number }

/** Canales a grabar: uno por lente (las multilente cuentan cada lente). */
export function recordingChannelsDetail(project: Project, codec: Codec): CamChannels[] {
  const out: CamChannels[] = [];
  for (const f of project.floors)
    for (const d of f.devices) {
      const p = productFor(d);
      if (!p) continue;
      const lenses = [p, ...(p.channels ?? []).map((_, i) => channelProduct(p, i))];
      out.push({ label: d.label, ref: refOf(p), channels: lenses.length, mbps: lenses.reduce((s, c) => s + channelMbps(c, codec), 0) });
    }
  return out;
}

export interface NvrOption {
  nvr: Nvr;
  /** Grabadores iguales necesarios (si uno solo no llega). */
  units: number;
  /** Discos por grabador. */
  disks: { n: number; sizeTB: number };
  /** Capacidad total instalada (TB). */
  installedTB: number;
}

export interface RecordingPlan {
  brand: string;
  series: string;
  codec: Codec;
  days: number;
  cams: CamChannels[];
  channels: number;
  mbps: number;
  maxMp: number;
  /** Almacenamiento total necesario (TB). */
  storageTB: number;
  /** Grabadores compatibles (el primero, el recomendado). */
  options: NvrOption[];
  chosen?: NvrOption;
  notes: string[];
}

/** Cómo cubre un grabador la necesidad: unidades, discos y capacidad, o null si no puede. */
function fit(n: Nvr, channels: number, mbps: number, maxMp: number, tb: number): NvrOption | null {
  if (maxMp && n.maxMp && n.maxMp < maxMp) return null;
  const perUnitTB = (n.hdd ?? 1) * (n.hddMaxTB ?? FALLBACK_BAY_TB);
  const units = Math.max(1, Math.ceil(channels / n.channels), n.inMbps ? Math.ceil(mbps / n.inMbps - 1e-9) : 1, Math.ceil(tb / perUnitTB - 1e-9));
  if (units > 4) return null;
  const disks = disksFor(tb / units, n);
  if (!disks) return null;
  return { nvr: n, units, disks, installedTB: units * disks.n * disks.sizeTB };
}

export function planRecording(project: Project, list: Nvr[] = NVRS): RecordingPlan {
  const r = project.recording ?? {};
  const brands = nvrBrands(list);
  const brand = r.brand && brands.includes(r.brand) ? r.brand : brands.includes(DEFAULT_NVR_BRAND) ? DEFAULT_NVR_BRAND : brands[0] ?? DEFAULT_NVR_BRAND;
  const series = r.series !== undefined && (r.series === ANY_SERIES || seriesFor(brand, list).includes(r.series)) ? r.series : defaultSeries(brand, list);
  const codecs = codecsFor(brand);
  const codec = r.codec && codecs.includes(r.codec) ? r.codec : codecs.includes(DEFAULT_CODEC) ? DEFAULT_CODEC : codecs[0];
  const days = r.days ?? DEFAULT_DAYS;
  const cams = recordingChannelsDetail(project, codec);
  const channels = cams.reduce((s, c) => s + c.channels, 0);
  const mbps = cams.reduce((s, c) => s + c.mbps, 0);
  let maxMp = 0;
  for (const f of project.floors)
    for (const d of f.devices) {
      const p = productFor(d);
      if (p && p.category !== 'termica') maxMp = Math.max(maxMp, p.resolution?.mp ?? 0);
    }
  const tb = storageTB(mbps, days);
  const notes: string[] = [];
  if (!channels) return { brand, series, codec, days, cams, channels, mbps, maxMp, storageTB: tb, options: [], notes };
  const pool = list.filter((n) => n.brand === brand && active(n) && (!series || seriesOf(n) === series));
  const options = pool
    .map((n) => fit(n, channels, mbps, maxMp, tb))
    .filter((x): x is NvrOption => !!x)
    // Uno solo antes que varios; luego el más justo en canales, bahías y ancho de banda
    .sort((a, b) => a.units - b.units || a.nvr.channels - b.nvr.channels || (a.nvr.hdd ?? 1) - (b.nvr.hdd ?? 1) || (a.nvr.inMbps ?? 1e9) - (b.nvr.inMbps ?? 1e9) || a.disks.n - b.disks.n || a.nvr.id.localeCompare(b.nvr.id));
  const chosen = (r.nvrId ? options.find((o) => o.nvr.id === r.nvrId) : undefined) ?? options[0];
  const where = `${brand}${series ? ` ${series}` : ''}`;
  if (!pool.length) notes.push(`No hay grabadores ${where} en el catálogo.`);
  else if (!chosen) notes.push(`Ningún grabador ${where} cubre ${channels} canales, ${Math.round(mbps)} Mbps y ${tb.toFixed(1)} TB: prueba otra serie o menos días.`);
  if (r.nvrId && chosen && chosen.nvr.id !== r.nvrId) notes.push(`El grabador elegido (${r.nvrId}) ya no cubre el proyecto: se recomienda otro.`);
  if (chosen && chosen.nvr.hddMaxTB == null) notes.push(`La ficha no da el máximo por bahía: se ha supuesto ${FALLBACK_BAY_TB} TB por disco.`);
  if (chosen && chosen.nvr.inMbps == null) notes.push('La ficha no da el ancho de banda de entrada: compruébalo.');
  if (chosen && chosen.units > 1) notes.push(`Un solo grabador no llega: ${chosen.units} iguales, repartiendo las cámaras.`);
  const sameHouse = (b: string) => b.startsWith(brand) || (brand === 'Hikvision' && /^(HiLook|EasyP)$/.test(b));
  const others = [...new Set(project.floors.flatMap((f) => f.devices).map((d) => productFor(d)?.brand).filter((b): b is string => !!b && !sameHouse(b)))];
  if (others.length) notes.push(`Las cámaras de ${others.join(', ')} grabarán en el ${brand} por ONVIF: comprueba la compatibilidad (la analítica y los eventos pueden no pasar).`);
  return { brand, series, codec, days, cams, channels, mbps, maxMp, storageTB: tb, options, chosen, notes };
}
