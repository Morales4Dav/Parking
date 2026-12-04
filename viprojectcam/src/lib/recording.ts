import type { CameraProduct, Codec, Project } from '../types';
import { productFor } from '../data/catalog';
import { NVRS, type Nvr } from '../data/nvr';
import { channelProduct } from './channels';

/**
 * Grabador recomendado y discos para N días de grabación continua.
 * Estimación orientativa: 25 fps, 24 h, escena de actividad media, flujo principal.
 */

export const CODECS: Codec[] = ['H.264', 'H.264+', 'H.265', 'H.265+'];
/** Bitrate relativo a H.264. Los «+» (smart codec) dependen mucho de la escena: valor medio. */
const CODEC_FACTOR: Record<Codec, number> = { 'H.264': 1, 'H.264+': 0.5, 'H.265': 0.55, 'H.265+': 0.3 };
export const DEFAULT_DAYS = 30;
export const DEFAULT_CODEC: Codec = 'H.265';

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
  return h264Mbps(mp) * CODEC_FACTOR[codec];
}

/** Las marcas de cámara que graban en el NVR de otra marca de la casa. */
const NVR_BRAND: Record<string, string> = {
  'Hikvision Value': 'Hikvision', 'Hikvision Pro': 'Hikvision', 'Hikvision Solutions': 'Hikvision', HiLook: 'Hikvision', EasyP: 'Hikvision',
};
const nvrBrandOf = (b: string) => NVR_BRAND[b] ?? b;

export interface BrandNeed { brand: string; channels: number; mbps: number; maxMp: number; cams: string[] }

/** Necesidades de grabación por marca (con los canales extra de las cámaras de 2 canales). */
export function recordingNeeds(project: Project, codec: Codec): BrandNeed[] {
  const by = new Map<string, BrandNeed>();
  for (const f of project.floors)
    for (const d of f.devices) {
      const p = productFor(d);
      if (!p) continue;
      const brand = nvrBrandOf(p.brand);
      const n = by.get(brand) ?? { brand, channels: 0, mbps: 0, maxMp: 0, cams: [] };
      const chans = [p, ...(p.channels ?? []).map((_, i) => channelProduct(p, i))];
      for (const c of chans) {
        n.channels++;
        n.mbps += channelMbps(c, codec);
        if (c.category !== 'termica') n.maxMp = Math.max(n.maxMp, c.resolution?.mp ?? 0);
      }
      n.cams.push(d.label);
      by.set(brand, n);
    }
  return [...by.values()].sort((a, b) => b.channels - a.channels);
}

/** TB (decimales, como los venden) para guardar `days` días a `mbps`. */
export const storageTB = (mbps: number, days: number) => (mbps * 86400 * days) / 8 / 1e6;

const DISK_TB = [1, 2, 3, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24];

/** Discos para `tb` en un grabador: el menor número de discos y, con ese número, el disco más pequeño. */
export function disksFor(tb: number, nvr: Pick<Nvr, 'hdd' | 'hddMaxTB'>): { n: number; sizeTB: number } | null {
  const bays = nvr.hdd ?? 1;
  const max = nvr.hddMaxTB ?? 8;
  const sizes = DISK_TB.filter((s) => s <= max);
  for (let n = 1; n <= bays; n++) {
    const s = sizes.find((x) => x * n >= tb);
    if (s) return { n, sizeTB: s };
  }
  return null;
}

export interface NvrPick {
  need: BrandNeed;
  storageTB: number;
  nvr?: Nvr;
  disks?: { n: number; sizeTB: number };
  /** Por qué no hay o qué falta comprobar. */
  note?: string;
}

/**
 * Grabador más pequeño de la misma marca que cumple canales, ancho de banda de entrada,
 * resolución máxima y que admita los discos necesarios. (Sin precios: «más pequeño» = menos canales,
 * luego menos ancho de banda y menos bahías.)
 */
export function recommendNvr(need: BrandNeed, days: number, list: Nvr[] = NVRS): NvrPick {
  const tb = storageTB(need.mbps, days);
  const same = list.filter((n) => n.brand === need.brand && (!n.status || n.status === 'Normal'));
  if (!same.length) return { need, storageTB: tb, note: `No hay grabadores de ${need.brand} en el catálogo: grabar por ONVIF en el de otra marca.` };
  const ok = same
    .filter((n) => n.channels >= need.channels && (n.inMbps == null || n.inMbps >= need.mbps) && (!n.maxMp || !need.maxMp || n.maxMp >= need.maxMp))
    .map((n) => ({ n, disks: disksFor(tb, n) }))
    .filter((x) => x.disks)
    .sort((a, b) => a.n.channels - b.n.channels || (a.n.inMbps ?? 1e9) - (b.n.inMbps ?? 1e9) || (a.n.hdd ?? 1) - (b.n.hdd ?? 1) || a.disks!.n - b.disks!.n);
  const best = ok[0];
  if (!best) return { need, storageTB: tb, note: `Ningún grabador de ${need.brand} cubre ${need.channels} canales, ${Math.round(need.mbps)} Mbps y ${tb.toFixed(1)} TB: hay que repartir en varios.` };
  return {
    need, storageTB: tb, nvr: best.n, disks: best.disks!,
    note: best.n.inMbps == null ? 'La ficha no da el ancho de banda de entrada: compruébalo.' : undefined,
  };
}
