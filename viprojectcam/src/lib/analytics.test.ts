import { describe, expect, it } from 'vitest';
import type { CameraProduct, PlacedCamera } from '../types';
import { ANALYTICS, analyticsById } from '../data/analytics';
import { analyticsRange, criterionPx, rowPersonPx } from './analytics';
import { cameraOptics } from './optics';

const thermal = (w: number, h: number, pitch: number, f: number): CameraProduct => ({
  id: `T${w}-${pitch}-${f}`, brand: 'Test', category: 'termica', form: 'bullet', resolution: { mp: 4, w: 2688, h: 1520 }, sensor: `${pitch} µm`,
  lens: { type: 'fija', minMm: f, maxMm: f }, hfovDeg: { atMin: (2 * Math.atan((w * pitch) / 1000 / (2 * f)) * 180) / Math.PI },
  thermal: { w, h, pitchUm: pitch, johnson: { det: [1, 1], rec: [1, 1], ide: [1, 1] } },
  sources: { hfov: 'ficha' }, active: true,
});
const visible: CameraProduct = {
  id: 'V', brand: 'Test', category: 'ip', form: 'bullet', resolution: { mp: 2, w: 1920, h: 1080 }, sensor: '1/2.8"',
  lens: { type: 'fija', minMm: 8, maxMm: 8 }, hfovDeg: { atMin: 35 }, sources: { hfov: 'ficha' }, active: true,
};
const cam = (extra: Partial<PlacedCamera> = {}): PlacedCamera => ({
  id: 'c', label: 'C1', productId: 'x', position: { lat: 40, lng: -3 }, bearingDeg: 0, heightM: 4, ...extra,
});
const proj = (id = 'davantis-daview-s') => ({ analytics: { thermalId: id } });
const range = (p: CameraProduct, c = cam(), pr: { analytics?: { thermalId?: string } } = proj()) => analyticsRange(c, p, cameraOptics(p, c), pr);

describe('analítica en térmicas con la tabla de Visiotech', () => {
  it('Xtralis ya no está en la lista', () => expect(ANALYTICS.some((a) => /xtralis/i.test(a.vendor))).toBe(false));
  it('cámara que coincide con una fila: dato de la tabla (DaView S, 35 mm, 384, 12 µm → 320 m)', () => {
    const r = range(thermal(384, 288, 12, 35))!;
    expect(r.method).toBe('tabla');
    expect(r.rangeM).toBe(320);
  });
  it('DaView LR con 100 mm, 640, 17 µm → 555 m', () => {
    expect(range(thermal(640, 512, 17, 100), cam(), proj('davantis-daview-lr'))!.rangeM).toBe(555);
  });
  it('criterio DaView S con 12 µm: unos 15 px de persona', () => {
    expect(criterionPx(analyticsById('davantis-daview-s')!, 12)).toBeGreaterThan(14);
    expect(criterionPx(analyticsById('davantis-daview-s')!, 12)).toBeLessThan(16.5);
  });
  it('lente que no está en la tabla: se calcula con el criterio y queda entre sus vecinas', () => {
    const r = range(thermal(384, 288, 12, 13))!;
    expect(r.method).toBe('criterio-px');
    expect(r.rangeM).toBeGreaterThan(100); // 10 mm → 100 m
    expect(r.rangeM).toBeLessThan(155); // 15 mm → 155 m
  });
  it('a igual focal, 12 µm llega más lejos que 17 µm (manda el tamaño de píxel)', () => {
    expect(range(thermal(384, 288, 12, 30))!.rangeM).toBeGreaterThan(range(thermal(640, 480, 17, 30))!.rangeM);
  });
  it('VL-NANO da también vehículos', () => {
    const r = range(thermal(384, 288, 12, 13), cam(), proj('videologic-vl-nano'))!;
    expect(r.rangeM).toBe(150);
    expect(r.vehicleM).toBe(200);
  });
  it('cada fila de la tabla da su propio criterio (sanidad de datos: 8–20 px)', () => {
    for (const a of ANALYTICS) for (const row of a.rows) {
      expect(rowPersonPx(row)).toBeGreaterThan(8);
      expect(rowPersonPx(row)).toBeLessThan(20);
    }
  });
  it('las visibles no llevan analítica (de momento)', () => {
    expect(range(visible, cam({ analytics: { choice: 'davantis-daview-s' } }))).toBeNull();
  });
  it('sin analítica en el proyecto no hay alcance; la cámara puede elegirla o quitarla', () => {
    expect(range(thermal(384, 288, 12, 35), cam(), {})).toBeNull();
    expect(range(thermal(384, 288, 12, 35), cam({ analytics: { choice: 'davantis-daview-s' } }), {})!.rangeM).toBe(320);
    expect(range(thermal(384, 288, 12, 35), cam({ analytics: { choice: 'ninguna' } }))).toBeNull();
  });
  it('proyectos antiguos con DFUSION pasan a DaView', () => {
    expect(analyticsById('davantis-dfusion3-t')!.product).toBe('DaView S');
  });
  it('la inclinación puede recortar el alcance efectivo', () => {
    const r = range(thermal(384, 288, 12, 35), cam({ tiltDeg: 6, tiltAuto: false }))!;
    expect(r.reachM).toBeLessThan(r.rangeM);
  });
});
