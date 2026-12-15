import { describe, expect, it } from 'vitest';
import type { CameraProduct } from '../types';
import { cameraPower, solarSizing, worstDayHours, worstSunHours } from './power';
import { genericProduct, defaultGeneric } from './generic';

const base = (over: Partial<CameraProduct>): CameraProduct => ({
  id: 'X', brand: 'Test', category: 'ip', form: 'bullet', resolution: { mp: 4, w: 2688, h: 1520 }, sensor: '1/2.8"',
  lens: { type: 'fija', minMm: 2.8, maxMm: 2.8 }, hfovDeg: { atMin: 100 }, sources: {}, active: true, irM: 30, ...over,
});

describe('consumo de la cámara', () => {
  it('visible con IR: solo máximo de ficha → 50 % de día y 80 % de noche', () => {
    const p = cameraPower(base({ power: { maxW: 6, src: 'ficha', dc12: true } }));
    expect(p).toMatchObject({ dayW: 3, nightW: 4.8, src: 'estimado', kind: 'visibleIR' });
  });
  it('ficha con IR off / IR on: usa el de día real', () => {
    const p = cameraPower(base({ power: { maxW: 12.95, dayW: 9, src: 'ficha' } }));
    expect(p.dayW).toBe(9);
    expect(p.nightW).toBeCloseTo(12.2, 1);
  });
  it('térmica sola: igual de día que de noche; biespectro sube de noche', () => {
    const t = genericProduct(defaultGeneric('termica'));
    const b = genericProduct(defaultGeneric('biespectro'));
    const pt = cameraPower({ ...t, power: { maxW: 10, src: 'ficha' } });
    const pb = cameraPower({ ...b, power: { maxW: 10, src: 'ficha' } });
    expect(pt.dayW).toBe(pt.nightW);
    expect(pb.kind).toBe('biespectro');
    expect(pb.nightW).toBeGreaterThan(pb.dayW);
    expect(b.channels?.[0].kind).toBe('visible');
  });
  it('lo escrito por el usuario manda; sin dato → «sin»', () => {
    expect(cameraPower(base({ power: { maxW: 6, src: 'ficha' } }), { power: { mode: 'solar', dayW: 2, nightW: 3 } })).toMatchObject({ dayW: 2, nightW: 3, src: 'usuario' });
    expect(cameraPower(base({})).src).toBe('sin');
  });
});

describe('kit solar', () => {
  it('horas del peor día en Madrid ≈ 9,3 h; sol pico ≈ 2,6 h', () => {
    expect(worstDayHours(40.4)).toBeCloseTo(9.3, 0);
    expect(worstSunHours(40)).toBeCloseTo(2.6, 1);
  });
  it('biespectro de 8 W en Madrid: recomienda un kit que aguanta 3 días o más', () => {
    const b = { ...genericProduct(defaultGeneric('biespectro')), power: { maxW: 8, src: 'ficha' as const, dc12: true } };
    const sz = solarSizing({ lat: 40.4, lng: -3.7 }, [{ power: cameraPower(b), product: b }]);
    expect(sz.dailyWh).toBeGreaterThan(140);
    expect(sz.dailyWh).toBeLessThan(160);
    expect(sz.recommended?.autonomyDays).toBeGreaterThanOrEqual(3);
    expect(sz.recommended?.panelOk).toBe(true);
    // el más pequeño que cumple: los anteriores no llegan
    const i = sz.kits.indexOf(sz.recommended!);
    expect(sz.kits.slice(0, i).every((k) => !k.ok)).toBe(true);
  });
  it('cámara solo PoE: pide inyector', () => {
    const p = base({ power: { maxW: 6, src: 'ficha', poeOnly: true } });
    expect(solarSizing({ lat: 40, lng: 0 }, [{ power: cameraPower(p), product: p }]).needsPoeInjector).toBe(true);
  });
});
