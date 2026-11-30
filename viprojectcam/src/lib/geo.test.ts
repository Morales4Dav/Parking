import { describe, expect, it } from 'vitest';
import type { Wall } from '../types';
import {
  bearingDeg, coneRing, dest, distM, imagePxToLatLng, isObstructed, latLngToImagePx,
  metersPerPixelFromCalibration, overlayCorners, wallShadow,
} from './geo';

const C = { lat: 40.2932, lng: -3.711 };

describe('destino y distancia en metros reales', () => {
  it('dest + distM son consistentes (67 m)', () => {
    for (const b of [0, 45, 135, 270]) {
      const p = dest(C, 67, b);
      expect(distM(C, p)).toBeCloseTo(67, 1);
      expect(bearingDeg(C, p)).toBeCloseTo(b, 1);
    }
  });
  it('el borde del cono está a la distancia D', () => {
    const ring = coneRing(C, 0, 67, 90, 103);
    const p = { lng: ring[5][0], lat: ring[5][1] };
    expect(distM(C, p)).toBeCloseTo(67, 1);
  });
});

describe('muros', () => {
  const wall: Wall = { id: 'w', a: dest(C, 20, 80), b: dest(C, 20, 100), heightM: 3, kind: 'muro' };
  it('objetivo detrás del muro → obstruido', () => {
    expect(isObstructed(C, dest(C, 40, 90), [wall])).toBe(true);
    expect(isObstructed(C, dest(C, 10, 90), [wall])).toBe(false);
    expect(isObstructed(C, dest(C, 40, 180), [wall])).toBe(false);
  });
  it('genera sombra dentro del cono', () => {
    const cone = coneRing(C, 0, 67, 90, 103);
    const sh = wallShadow(C, wall, 67, cone);
    expect(sh).not.toBeNull();
  });
  it('muro fuera del cono no genera sombra', () => {
    const cone = coneRing(C, 0, 67, 270, 60);
    expect(wallShadow(C, wall, 67, cone)).toBeNull();
  });
});

describe('plano y calibración', () => {
  const o = { anchor: C, rotationDeg: -3.5, metersPerPixel: 0.05, imageW: 2000, imageH: 1500 };
  it('ida y vuelta píxel ↔ mapa', () => {
    const p = imagePxToLatLng(o, [1200, 800]);
    const [u, v] = latLngToImagePx(o, p);
    expect(u).toBeCloseTo(1200, 0);
    expect(v).toBeCloseTo(800, 0);
  });
  it('cota de 60 m: la regla mide 60 m (±1 %)', () => {
    const p1: [number, number] = [100, 1400];
    const p2: [number, number] = [1300, 1380];
    const mpp = metersPerPixelFromCalibration(p1, p2, 60);
    const cal = { ...o, metersPerPixel: mpp };
    const d = distM(imagePxToLatLng(cal, p1), imagePxToLatLng(cal, p2));
    expect(Math.abs(d - 60) / 60).toBeLessThan(0.01);
  });
  it('esquinas del plano a la escala correcta', () => {
    const [tl, tr, , bl] = overlayCorners(o);
    expect(distM(tl, tr)).toBeCloseTo(100, 0);
    expect(distM(tl, bl)).toBeCloseTo(75, 0);
  });
});
