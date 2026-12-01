import { describe, expect, it } from 'vitest';
import type { CameraProduct, PlacedCamera } from '../types';
import { ANALYTICS, analyticsById, type AnalyticsProduct } from '../data/analytics';
import { analyticsRange, requiredPersonPx } from './analytics';
import { cameraOptics } from './optics';

const thermal = (w: number, hfov: number, f: number): CameraProduct => ({
  id: `T${w}-${f}`, brand: 'Test', category: 'termica', form: 'bullet', resolution: { mp: 4, w: 2688, h: 1520 }, sensor: '12 µm',
  lens: { type: 'fija', minMm: f, maxMm: f }, hfovDeg: { atMin: hfov },
  thermal: { w, h: Math.round((w * 3) / 4), pitchUm: 12, johnson: { det: [1, 1], rec: [1, 1], ide: [1, 1] } },
  sources: { hfov: 'ficha' }, active: true,
});
const visible: CameraProduct = {
  id: 'V', brand: 'Test', category: 'ip', form: 'bullet', resolution: { mp: 2, w: 1920, h: 1080 }, sensor: '1/2.8"',
  lens: { type: 'fija', minMm: 8, maxMm: 8 }, hfovDeg: { atMin: 35 }, sources: { hfov: 'ficha' }, active: true,
};
const cam = (extra: Partial<PlacedCamera> = {}): PlacedCamera => ({
  id: 'c', label: 'C1', productId: 'x', position: { lat: 40, lng: -3 }, bearingDeg: 0, heightM: 4, tiltDeg: 3, ...extra,
});
// Analíticas de PRUEBA con datos de referencia conocidos (los del brief), solo para verificar el cálculo.
const TEST: AnalyticsProduct[] = [
  { id: 't-a', vendor: 'Prueba', product: 'Térmica A', kind: 'termica', ref: { px: 384, hfovDeg: 8, lensMm: 35, rangeM: 320, blindM: 39 } },
  { id: 't-b', vendor: 'Prueba', product: 'Térmica B', kind: 'termica', ref: { px: 640, hfovDeg: 6, lensMm: 100, rangeM: 555 } },
  { id: 'v-a', vendor: 'Prueba', product: 'Visible A', kind: 'visible', ref: { hfovDeg: 35, lensMm: 8, rangeM: 62 } },
];
const proj = { analytics: { thermalId: 't-a', visibleId: 'v-a' } };
const range = (p: CameraProduct, c = cam(), pr: { analytics?: { thermalId?: string; visibleId?: string } } = proj) => analyticsRange(c, p, cameraOptics(p, c), pr, TEST);

describe('analíticas vinculadas a la cámara del plano', () => {
  it('criterio de px de alto deducido de la referencia', () => {
    expect(requiredPersonPx(TEST[0])).toBeCloseTo(15.4, 1);
  });
  it('con la cámara de referencia sale su distancia (320 m)', () => {
    expect(range(thermal(384, 8, 35))!.rangeM).toBeCloseTo(320, 0);
  });
  it('otra analítica con su cámara de referencia: 555 m', () => {
    const r = range(thermal(640, 6, 100), cam({ analytics: { choice: 't-b' } }));
    expect(r!.rangeM).toBeCloseTo(555, 0);
  });
  it('visible: con 8 mm y 35° sale la referencia (62 m) y a más angular, menos alcance', () => {
    expect(range(visible)!.rangeM).toBeCloseTo(62, 0);
    expect(range({ ...visible, hfovDeg: { atMin: 90 } })!.rangeM).toBeLessThan(62);
  });
  it('sin analítica en el proyecto, no hay alcance; la cámara puede elegir la suya', () => {
    expect(range(thermal(384, 8, 35), cam(), {})).toBeNull();
    expect(range(thermal(384, 8, 35), cam({ analytics: { choice: 't-a' } }), {})!.rangeM).toBeCloseTo(320, 0);
  });
  it('la cámara puede quitarla aunque el proyecto la lleve', () => {
    expect(range(thermal(384, 8, 35), cam({ analytics: { choice: 'ninguna' } }))).toBeNull();
  });
  it('una analítica térmica no se aplica a una visible', () => {
    expect(range(visible, cam({ analytics: { choice: 't-a' } }))).toBeNull();
  });
  it('la inclinación recorta el alcance efectivo', () => {
    const r = range(thermal(384, 8, 35), cam({ tiltDeg: 6 }))!;
    expect(r.reachM).toBeLessThan(r.rangeM);
  });
  it('Daview sin ficha todavía: no da distancia; los proyectos con DFUSION pasan a Daview', () => {
    const p = thermal(384, 8, 35);
    const c = cam({ analytics: { choice: 'davantis-daview-t' } });
    expect(analyticsRange(c, p, cameraOptics(p, c), {})).toBeNull();
    expect(analyticsById('davantis-dfusion3-t')!.product).toBe('Daview');
    expect(ANALYTICS.some((a) => /dfusion/i.test(a.product))).toBe(false);
  });
  it('alcance manual', () => {
    expect(range(visible, cam({ analytics: { choice: 'manual', manualRangeM: 120 } }))!.rangeM).toBe(120);
  });
});
