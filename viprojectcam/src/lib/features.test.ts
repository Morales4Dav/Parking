import { describe, expect, it } from 'vitest';
import type { CameraProduct, PlacedCamera } from '../types';
import { cameraOptics } from './optics';
import { coverTargetM, coverTiltDeg, syncBlindCovers } from './blindCover';
import { channelCamera, channelProduct } from './channels';
import { rayHit, type TerrainRay } from './terrain';
import { genericProduct } from './generic';

const thermal = genericProduct({ kind: 'termica', form: 'bullet', w: 256, h: 192, sensor: '12 µm', lensMinMm: 3.2, lensMaxMm: 3.2, thermal: { w: 256, h: 192, pitchUm: 12 } });
const cam = (patch: Partial<PlacedCamera> = {}): PlacedCamera => ({ id: 'c', label: 'C1', productId: 'X', position: { lat: 40, lng: -3 }, bearingDeg: 0, heightM: 5, ...patch });

describe('modo pasillo', () => {
  it('cambia el ancho por el alto y mantiene el alcance', () => {
    const a = cameraOptics(thermal, cam());
    const b = cameraOptics(thermal, cam({ corridor: true }));
    expect(b.hfovDeg).toBeCloseTo(a.vfovDeg, 6);
    expect(b.vfovDeg).toBeCloseTo(a.hfovDeg, 6);
    expect(b.dori.D).toBeCloseTo(a.dori.D, 6);
  });
});

describe('ángulo ciego', () => {
  it('apunta al pie del poste si le da el ángulo vertical', () => {
    // 5 m de altura y 10 m de zona ciega: el borde superior baja 26,6°; con 70° de alto llega a la vertical
    expect(coverTiltDeg(5, 70, 10)).toBeCloseTo(90 - 35, 6);
    // con 50° no llega: el borde superior va a 40 m y el inferior a 57,1° (≈ 3,2 m del poste)
    const t = coverTiltDeg(5, 50, 40);
    expect(5 / Math.tan(((t + 25) * Math.PI) / 180)).toBeCloseTo(3.24, 1);
  });
  it('si no le da, el borde superior llega a la distancia pedida', () => {
    const t = coverTiltDeg(5, 30, 50);
    const upper = t - 15;
    expect(5 / Math.tan((upper * Math.PI) / 180)).toBeCloseTo(50, 3);
  });
  it('solapa un 15 % con la principal', () => {
    expect(coverTargetM(20)).toBeCloseTo(24, 6);
  });
  it('quita las cámaras de ángulo ciego huérfanas', () => {
    const list = syncBlindCovers([cam({ id: 'h', parentId: 'nadie' })], () => 'n');
    expect(list).toHaveLength(0);
  });
});

describe('canales extra', () => {
  const tandem = {
    id: 'T', brand: 'H', category: 'ptz', form: 'ptz', resolution: { mp: 4, w: 2560, h: 1440 }, sensor: '1/2.8"',
    lens: { type: 'motorizada', minMm: 4.8, maxMm: 120 }, hfovDeg: { atMin: 56, atMax: 2.3 }, sources: {}, active: true,
    channels: [{ kind: 'panoramica', linked: false, lens: { type: 'fija', minMm: 2.8, maxMm: 2.8 }, hfovDeg: { atMin: 108 }, resolution: { mp: 4, w: 2560, h: 1440 } }],
  } as unknown as CameraProduct;
  it('la panorámica de un tándem es una cámara fija con su ángulo y su orientación', () => {
    const p = channelProduct(tandem, 0);
    expect(p.category).toBe('ip');
    expect(p.hfovDeg.atMin).toBe(108);
    const c = channelCamera(cam({ bearingDeg: 30, channels: [{ bearingDeg: 200 }] }), tandem, 0, 10);
    expect(c.bearingDeg).toBe(200);
    expect(cameraOptics(p, c).usesTilt).toBe(true);
  });
});

describe('relieve', () => {
  const ray = (slope: number): TerrainRay => {
    const d = Array.from({ length: 200 }, (_, i) => 1 + i);
    return { d, g: d.map((x) => x * slope), visible: d.map(() => true) };
  };
  it('en llano el rayo corta donde dice la trigonometría', () => {
    expect(rayHit(ray(0), 5, 10)).toBeCloseTo(5 / Math.tan((10 * Math.PI) / 180), 1);
  });
  it('cuesta arriba corta antes, cuesta abajo después', () => {
    const flat = rayHit(ray(0), 5, 10);
    expect(rayHit(ray(0.05), 5, 10)).toBeLessThan(flat);
    expect(rayHit(ray(-0.05), 5, 10)).toBeGreaterThan(flat);
  });
});
