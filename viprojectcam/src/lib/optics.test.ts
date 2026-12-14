import { describe, expect, it } from 'vitest';
import seed from '../data/specs-verified.json';
import type { CameraProduct } from '../types';
const CATALOG = seed as unknown as CameraProduct[];
import type { PlacedCamera } from '../types';
import { shownRange } from './scene';
import {
  blindZone, blurFace, fractionAbove, blurPlate, cameraOptics, cardinal, computeDori, distanceForPpm,
  doriFromSensor, doriLevelAt, focalForHfov, hfovFromSensor, hfovAtFocal, lensFromReference, ppmAt, sceneWidth, tiltSlider, tiltText,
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

describe('zoom e inclinación (fallo de las teles)', () => {
  const sf = (lmin: number, lmax: number, h: [number, number], v: [number, number], W: number[], T: number[]) => ({
    id: 'SF', brand: 'Safire Smart', category: 'ip' as const, form: 'bullet' as const, resolution: { mp: 4, w: 2688, h: 1520 }, sensor: '1/3"',
    lens: { type: 'motorizada' as const, minMm: lmin, maxMm: lmax }, hfovDeg: { atMin: h[0], atMax: h[1] }, vfovDeg: { atMin: v[0], atMax: v[1] },
    dori: { atMin: { D: W[0], O: W[1], R: W[2], I: W[3] }, atMax: { D: T[0], O: T[1], R: T[2], I: T[3] } },
    sources: { dori: 'ficha' as const }, active: true,
  });
  const cams = [
    sf(2.8, 12, [100, 28.9], [54.5, 16.7], [58, 23, 11, 5], [205, 82, 41, 20]),
    sf(7, 22, [43, 18], [25, 11], [137, 55, 27, 14], [316, 126, 63, 32]),
    sf(5, 50, [45.5, 7], [26, 5], [73, 29, 15, 7], [497, 199, 99, 50]),
  ];
  it('ficha Safire: DORI de ficha en los extremos (W y T)', () => {
    expect(cameraOptics(cams[1], cam('x', { focalMm: 7 })).dori.D).toBe(137);
    expect(cameraOptics(cams[1], cam('x', { focalMm: 22 })).dori.D).toBe(316);
  });
  it('con inclinación automática, al hacer zoom el alcance dibujado nunca baja', () => {
    for (const p of cams) {
      let prev = 0;
      for (let f = p.lens.minMm; f <= p.lens.maxMm + 1e-9; f += 0.2) {
        const o = cameraOptics(p, cam('x', { focalMm: f, tiltDeg: undefined, heightM: 3.5 }));
        expect(o.reachM).toBeCloseTo(o.dori.D, 6); // no se recorta
        expect(o.reachM).toBeGreaterThanOrEqual(prev - 1e-6);
        prev = o.reachM;
      }
    }
  });
  it('con 25° fijos la tele se recorta (era el fallo), y la app lo detecta', () => {
    const o = cameraOptics(cams[0], cam('x', { focalMm: 12, tiltDeg: 25, tiltAuto: false }));
    expect(o.reachM).toBeLessThan(o.dori.D);
  });
  it('la 2,8-12 a 8,6 mm ya no pierde alcance', () => {
    const a = cameraOptics(cams[0], cam('x', { focalMm: 8.6 }));
    const b = cameraOptics(cams[0], cam('x', { focalMm: 10 }));
    expect(b.reachM).toBeGreaterThan(a.reachM);
  });
});

describe('recorte del haz con el tirador', () => {
  const p = CATALOG.find((x) => x.id === 'DS-2CD2143G2-I(2.8MM)')!;
  const st = (displayRange?: PlacedCamera['displayRange']) => {
    const c = cam('x', { displayRange });
    return shownRange(c, cameraOptics(p, c));
  };
  it('sin recorte: alcance completo', () => expect(st().shownM).toBe(67));
  it('enganchado a reconocimiento: 13 m', () => expect(st({ level: 'R' })).toEqual({ shownM: 13, shownLevel: 'R' }));
  it('nunca más allá del máximo', () => expect(st({ m: 500 }).shownM).toBe(67));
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

describe('inclinación vertical (0° horizontal, negativo hacia abajo)', () => {
  const P = 'DS-2CD2143G2-I(2.8MM)';
  it('limitada a la máxima útil, que crece con la altura', () => {
    const lo = cameraOptics(prod(P), cam(P, { heightM: 3, tiltDeg: 80, tiltAuto: false, tiltLimited: true }));
    const hi = cameraOptics(prod(P), cam(P, { heightM: 10, tiltDeg: 80, tiltAuto: false, tiltLimited: true }));
    expect(lo.tiltDeg).toBeCloseTo(lo.tiltMaxDeg, 6);
    expect(hi.tiltMaxDeg).toBeGreaterThan(lo.tiltMaxDeg);
    // en la máxima útil, el borde superior aún llega a la distancia de detección
    expect(lo.farM).toBeGreaterThanOrEqual(lo.dori.D);
  });
  it('a −5° no se toca y las cámaras antiguas sin límite conservan su inclinación', () => {
    expect(cameraOptics(prod(P), cam(P, { tiltDeg: 5, tiltAuto: false, tiltLimited: true })).tiltDeg).toBe(5);
    expect(cameraOptics(prod(P), cam(P, { tiltDeg: 80, tiltAuto: false })).tiltDeg).toBe(80);
  });
  it('deslizador y texto', () => {
    const o = cameraOptics(prod(P), cam(P, { tiltDeg: 5, tiltAuto: false, tiltLimited: true }));
    const s = tiltSlider(o);
    expect(s.value).toBe(-5);
    expect(s.min).toBeLessThan(-20);
    expect(s.toTilt(-90)).toBeCloseTo(o.tiltMaxDeg, 6);
    expect(tiltText(5, String)).toBe('−5°');
    expect(tiltText(0, String)).toBe('0°');
  });
});

describe('calculadora de píxeles por metro', () => {
  it('distancia en diagonal y escena máxima por resolución', async () => {
    const { slantM, genericRows } = await import('./ppmTool');
    const i = { ppm: 250, heightM: 4, distanceM: 10, targetHeightM: 1.6 };
    expect(slantM(i)).toBeCloseTo(Math.hypot(10, 2.4), 6);
    const r4 = genericRows(i).find((r) => r.mp === 4)!;
    expect(r4.maxSceneM).toBeCloseTo(2560 / 250, 6);
  });
  it('las cámaras recomendadas cumplen los px/m', async () => {
    const { catalogFits } = await import('./ppmTool');
    const fits = catalogFits({ ppm: 125, heightM: 3, distanceM: 8, targetHeightM: 1.6 }, CATALOG);
    expect(fits.length).toBeGreaterThan(0);
    for (const f of fits.slice(0, 20)) expect(f.ppm).toBeGreaterThanOrEqual(125 * 0.98);
  });
});
