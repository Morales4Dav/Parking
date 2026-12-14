import { describe, expect, it } from 'vitest';
import type { Wall } from '../types';
import {
  parseCoords,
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

describe('precisión frente a la geodésica WGS84 exacta (GeographicLib)', () => {
  // Puntos a 67 m de (40.4, -3.7) calculados con GeographicLib (Karney) sobre el elipsoide WGS84
  const REF = [
    { az: 0, lat: 40.4006033735, lng: -3.7000000000 },
    { az: 90, lat: 40.3999999973, lng: -3.6992107759 },
    { az: 45, lat: 40.4004266481, lng: -3.6994419307 },
  ];
  it('distM mide 67 m con error < 1 mm', () => {
    for (const r of REF) expect(Math.abs(distM({ lat: 40.4, lng: -3.7 }, r) - 67)).toBeLessThan(0.001);
  });
  it('dest cae a < 1 mm del punto exacto', () => {
    for (const r of REF) expect(distM(dest({ lat: 40.4, lng: -3.7 }, 67, r.az), r)).toBeLessThan(0.001);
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
  it('muro largo con los dos extremos fuera de alcance también genera sombra', () => {
    const cone = coneRing(C, 0, 62.7, 0, 103);
    const long: Wall = { id: 'l', a: dest(C, Math.hypot(110, 25), -77.2), b: dest(C, Math.hypot(110, 25), 77.2), heightM: 8, kind: 'muro' };
    expect(wallShadow(C, long, 62.7, cone)).not.toBeNull();
    expect(isObstructed(C, dest(C, 40, 0), [long])).toBe(true);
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

describe('coordenadas escritas a mano', () => {
  it('grados, minutos y segundos como Google Earth', () => {
    const c = parseCoords(`7°42'14.38"S 77°38'43.61"W`)!;
    expect(c.lat).toBeCloseTo(-7.703994, 5);
    expect(c.lng).toBeCloseTo(-77.645447, 5);
  });
  it('decimales y oeste como O', () => {
    expect(parseCoords('40.4168, -3.7038')).toEqual({ lat: 40.4168, lng: -3.7038 });
    expect(parseCoords(`40°25'0"N 3°42'13"O`)!.lng).toBeCloseTo(-3.70361, 4);
  });
  it('texto normal no son coordenadas', () => {
    expect(parseCoords('Calle Mayor 1, Madrid')).toBeNull();
  });
});

describe('traducción de textos con datos', () => {
  it('el patrón más concreto gana', async () => {
    const { tr } = await import('../i18n');
    expect(tr('Versión 14/12/26 · 1.457 cámaras', 'it')).toBe('Versione 14/12/26 · 1.457 telecamere');
    expect(tr(' · como administrador ves todos', 'en')).toBe(' · as an administrator you see them all');
  });
});
