import type { CameraProduct, ChannelSpec, PlacedCamera } from '../types';
import { SENSOR_WIDTH_MM, hfovFromSensor } from './optics';

/**
 * Cámaras de 2 canales (tándem, bi-espectro, doble lente): cada canal extra se trata como una cámara
 * «virtual» en el mismo poste, con su óptica. El canal 1 es la cámara tal cual.
 */

export const CHANNEL_KIND_LABEL: Record<ChannelSpec['kind'], string> = {
  panoramica: 'Panorámica',
  visible: 'Visible',
  ptz: 'Lente PT',
  segunda: 'Segunda lente',
};

export const channelCount = (p: CameraProduct | undefined) => 1 + (p?.channels?.length ?? 0);

const cache = new WeakMap<CameraProduct, CameraProduct[]>();

/** Producto equivalente al canal extra `i` (0 = el segundo canal). */
export function channelProduct(p: CameraProduct, i: number): CameraProduct {
  let list = cache.get(p);
  if (!list) {
    list = [];
    cache.set(p, list);
  }
  if (list[i]) return list[i];
  const ch = p.channels![i];
  const lens = ch.lens ?? p.lens;
  const sensor = ch.sensor ?? (p.category === 'termica' ? '1/2.8"' : p.sensor);
  const sw = SENSOR_WIDTH_MM[sensor] ?? 5.1;
  const vari = lens.maxMm > lens.minMm;
  const hfov = ch.hfovDeg ?? { atMin: hfovFromSensor(sw, lens.minMm), ...(vari ? { atMax: hfovFromSensor(sw, lens.maxMm) } : {}) };
  const isPtz = !!ch.ptz;
  const q: CameraProduct = {
    id: `${p.id}#${i + 2}`,
    displayRef: `${p.displayRef ?? p.id} · canal ${i + 2}`,
    brand: p.brand,
    category: isPtz ? 'ptz' : p.category === 'lpr' ? 'lpr' : 'ip',
    form: isPtz ? 'ptz' : p.form === 'ptz' ? 'domo' : p.form,
    resolution: ch.resolution ?? p.resolution,
    sensor,
    sensorWidthMm: SENSOR_WIDTH_MM[sensor] ? undefined : sw,
    lens: { ...lens },
    hfovDeg: hfov,
    vfovDeg: ch.vfovDeg,
    irM: ch.irM ?? (p.category === 'termica' ? undefined : p.irM),
    dori: ch.dori,
    sources: { lens: 'ficha', hfov: ch.hfovDeg ? 'ficha' : 'calculado', ...(ch.dori ? { dori: 'ficha' as const } : {}), resolution: ch.resolution ? 'ficha' : 'calculado' },
    active: p.active,
    specsPending: ch.pending,
  };
  list[i] = q;
  return q;
}

/** Cámara colocada equivalente al canal extra `i`: mismo poste; orientación propia o la del canal 1. */
export function channelCamera(cam: PlacedCamera, p: CameraProduct, i: number, mainTiltDeg: number): PlacedCamera {
  const ch = p.channels![i];
  const s = cam.channels?.[i] ?? {};
  const linked = ch.linked;
  return {
    id: `${cam.id}#${i + 2}`,
    label: `${cam.label}·${i + 2}`,
    productId: `${p.id}#${i + 2}`,
    position: cam.position,
    heightM: cam.heightM,
    bearingDeg: linked ? cam.bearingDeg : s.bearingDeg ?? (cam.bearingDeg + (ch.offsetDeg ?? 0)) % 360,
    // Si va unida al canal 1 (mismo cuerpo), tiene su misma inclinación
    tiltAuto: linked || ch.fixedTiltDeg != null ? false : s.tiltAuto ?? (cam.tiltLimited ? false : undefined),
    tiltDeg: linked ? mainTiltDeg : ch.fixedTiltDeg ?? s.tiltDeg ?? (cam.tiltLimited ? 5 : undefined),
    tiltLimited: !linked && ch.fixedTiltDeg == null && cam.tiltLimited,
    focalMm: s.focalMm,
    displayRange: s.displayRange,
    corridor: linked ? cam.corridor : undefined,
    analytics: { choice: 'ninguna' },
    locked: cam.locked,
  };
}

/** Nombre corto de un canal extra: «Canal 2 · Panorámica 2,8 mm». */
export function channelLabel(p: CameraProduct, i: number) {
  const ch = p.channels![i];
  const l = ch.lens ?? p.lens;
  const lens = l.maxMm > l.minMm ? `${l.minMm}–${l.maxMm} mm` : `${l.minMm} mm`;
  const what = ch.fixedTiltDeg === 90 ? 'Lente hacia abajo' : ch.kind === 'segunda' ? `Lente ${i + 2}` : CHANNEL_KIND_LABEL[ch.kind];
  return `Canal ${i + 2} · ${what} ${lens.replace('.', ',')}`;
}

/**
 * ¿Se oculta en el plano el canal extra `i`? Lo que elija el usuario; si no ha elegido, el canal visible
 * de una térmica bi-espectro va oculto (lo que interesa en el plano es la térmica).
 */
export function channelHidden(cam: PlacedCamera, p: CameraProduct, i: number): boolean {
  const s = cam.channels?.[i]?.hidden;
  if (s != null) return s;
  return p.category === 'termica' && p.channels?.[i]?.kind === 'visible';
}
