import { describe, expect, it } from 'vitest';
import seed from '../data/specs-verified.json';
import type { CameraProduct } from '../types';
const CATALOG = seed as unknown as CameraProduct[];
import type { PlacedCamera } from '../types';
import {
  blindZone, blurFace, fractionAbove, blurPlate, cameraOptics, cardinal, computeDori, distanceForPpm,
  doriFromSensor, doriLevelAt, focalForHfov, hfovFromSensor, hfovAtFocal, lensFromReference, ppmAt, sceneWidth,
} from './optics';

const prod = (id: string) => CATALOG.find((p) => p.id === id)!;
const cam = (productId: string, extra: Partial<PlacedCamera> = {}): PlacedCamera => ({
  id: 'c', label: 'C1', productId, position: { lat: 40, lng: -3 }, bearingDeg: 0, heightM: 3.5, tiltDeg: 25, ...extra,
});

describe('densidad de píxeles', () => {
  it('anchura de escena y ppm', () => {
    expect(sceneWidth(10, 90)).toBeCloseTo(20, 6);
    expect(ppmAt(10, 2000, 90)).toBeCloseTo(100, 6);
  });
  it('distancia para un umbral es la inversa de ppm', () => {
    const d = distanceForPpm(2688, 103, 25);
    expect(ppmAt(d, 2688, 103)).toBeCloseTo(25, 6);
  });
  it('DORI calculado respeta el orden I < R < O < D y la proporción de umbrales', () => {
    const d = computeDori(2688, 103);
    expect(d.I).toBeLessThan(d.R);
    expect(d.R).toBeLessThan(d.O);
    expect(d.O).toBeLessThan(d.D);
    expect(d.D / d.I).toBeCloseTo(10, 6);
  });
});

describe('prioridad de la ficha', () => {
  it('DS-2CD2143G2-I 2,8 mm usa DORI de ficha 67/26/13/6', () => {
    const o = cameraOptics(prod('DS-2CD2143G2-I(2.8MM)'), cam('x'));
    expect(o.dori).toEqual({ D: 67, O: 26, R: 13, I: 6 });
    expect(o.doriSource).toBe('ficha');
  });
  it('varifocal sin DORI de ficha → calculado', () => {
    const o = cameraOptics(prod('DS-2CD2643G2-IZS'), cam('x', { focalMm: 6 }));
    expect(o.doriSource).toBe('calculado');
    expect(o.hfovSource).toBe('calculado');
  });
  it('nivel DORI a 16 m con la 2143 es Observación', () => {
    expect(doriLevelAt(16, { D: 67, O: 26, R: 13, I: 6 })).toBe('O');
    expect(doriLevelAt(80, { D: 67, O: 26, R: 13, I: 6 })).toBeNull();
  });
});

describe('DORI con lente + sensor + resolución', () => {
  it('reproduce la ficha de la DS-2CD2143G2-I 4 mm (2688 px × 2,0 µm)', () => {
    const d = doriFromSensor(4, 2688, 2688 * 0.002);
    expect(d.D).toBeCloseTo(80, 1);
    expect(d.O).toBeCloseTo(32, 1);
    expect(d.R).toBeCloseTo(16, 1);
    expect(d.I).toBeCloseTo(8, 1);
  });
  it('equivale a usar el HFOV de la fórmula del sensor', () => {
    const h = hfovFromSensor(5.1, 6);
    expect(doriFromSensor(6, 2560, 5.1).D).toBeCloseTo(computeDori(2560, h).D, 6);
  });
});

describe('lentes', () => {
  it('HFOV interpolado respeta los extremos y decrece con la focal', () => {
    const p = prod('DS-2CD2643G2-IZS');
    expect(hfovAtFocal(p, 2.8)).toBeCloseTo(103, 6);
    expect(hfovAtFocal(p, 12)).toBeCloseTo(22.6, 6);
    const mid = hfovAtFocal(p, 6);
    expect(mid).toBeLessThan(103);
    expect(mid).toBeGreaterThan(22.6);
    expect(focalForHfov(p, mid)).toBeCloseTo(6, 3);
  });
  it('regla Visiotech', () => {
    expect(lensFromReference('DS-2CD2143G2-I(4MM)')).toMatchObject({ minMm: 4, maxMm: 4, source: 'ficha' });
    expect(lensFromReference('DS-2CD2T46G2(8-32MM)')).toMatchObject({ type: 'varifocal', minMm: 8, maxMm: 32 });
    expect(lensFromReference('DS-2CD1043G0-I(0.75MM)')).toMatchObject({ minMm: 0.75 });
    expect(lensFromReference('DS-2CD2143G2-I')).toMatchObject({ minMm: 2.8, maxMm: 2.8, source: 'regla' });
    expect(lensFromReference('DS-2CD2643G2-IZS')).toMatchObject({ minMm: 2.8, maxMm: 12, source: 'regla' });
    expect(lensFromReference('SF-IPD386A-4E1', { brand: 'Safire Smart' })).toMatchObject({ minMm: 3.6, source: 'regla' });
  });
});

describe('zona ciega', () => {
  it('h / tan(α + β/2)', () => {
    const z = blindZone(3.5, 25, 60);
    expect(z.blindM).toBeCloseTo(3.5 / Math.tan((55 * Math.PI) / 180), 6);
    expect(z.farM).toBe(Infinity);
  });
  it('inclinación fuerte limita el alcance', () => {
    const z = blindZone(4, 40, 30);
    expect(z.farM).toBeCloseTo(4 / Math.tan((25 * Math.PI) / 180), 6);
  });
  it('subir la cámara aumenta la zona ciega', () => {
    expect(blindZone(6, 25, 58).blindM).toBeGreaterThan(blindZone(3, 25, 58).blindM);
  });
});

describe('cielo en la imagen', () => {
  it('cámara horizontal: mitad cielo', () => expect(fractionAbove(0, 58)).toBeCloseTo(0.5, 6));
  it('inclinación ≥ VFOV/2: sin cielo', () => expect(fractionAbove(29, 58)).toBe(0));
  it('3,5 m · 25° · VFOV 58°: unos 5 % de cielo', () => {
    const f = fractionAbove(25, 58);
    expect(f).toBeCloseTo((1 - Math.tan((25 * Math.PI) / 180) / Math.tan((29 * Math.PI) / 180)) / 2, 6);
    expect(f * 100).toBeGreaterThan(3);
    expect(f * 100).toBeLessThan(8);
  });
  it('un obstáculo que se eleva sobre el horizonte reduce el cielo', () => {
    expect(fractionAbove(10, 58, 5)).toBeLessThan(fractionAbove(10, 58, 0));
  });
});

describe('simulación', () => {
  it('desenfoque nulo por encima del umbral y acotado', () => {
    expect(blurFace(300)).toBe(0);
    expect(blurFace(1)).toBe(12);
    expect(blurPlate(200)).toBe(0);
    expect(blurPlate(1)).toBe(8);
  });
  it('puntos cardinales', () => {
    expect(cardinal(0)).toBe('N');
    expect(cardinal(44)).toBe('NE');
    expect(cardinal(225)).toBe('SO');
    expect(cardinal(-90)).toBe('O');
  });
});
