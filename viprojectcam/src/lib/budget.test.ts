import { describe, expect, it } from 'vitest';
import type { PlacedCamera, Project } from '../types';
import { analyticsById } from '../data/analytics';
import { budgetLines, serversFor } from './budget';
import { GENERIC_ID, defaultGeneric } from './generic';

const vln = analyticsById('videologic-vl-nano')!.licencia!.servidor!;
const pick = (n: number) => Object.fromEntries(serversFor(n, vln));

describe('servidores Videologic VL-NANO por canales', () => {
  it('1 → IA02', () => expect(pick(1)).toEqual({ 'VA-VLN-IA02': 1 }));
  it('8 → IA08', () => expect(pick(8)).toEqual({ 'VA-VLN-IA08': 1 }));
  it('11 → IA08 + IA04', () => expect(pick(11)).toEqual({ 'VA-VLN-IA08': 1, 'VA-VLN-IA04': 1 }));
  it('17 → 2 × IA08 + IA02', () => expect(pick(17)).toEqual({ 'VA-VLN-IA08': 2, 'VA-VLN-IA02': 1 }));
});

describe('licencias de analítica en el presupuesto', () => {
  const thermal = (n: number, extra: Partial<PlacedCamera> = {}): PlacedCamera => ({
    id: `c${n}`, label: `C${n}`, productId: GENERIC_ID, generic: defaultGeneric('termica'),
    position: { lat: 40, lng: -3 }, bearingDeg: 0, heightM: 4, ...extra,
  });
  const project = (devices: PlacedCamera[], thermalId?: string): Project => ({
    id: 'p', name: 'P', type: 'perimetral', base: 'mapa', baseLayer: 'satelite', ownerId: 'u', shares: [],
    floors: [{ id: 'f', name: 'E', overlays: [], walls: [], devices, markups: [] }],
    analytics: thermalId ? { thermalId } : undefined, createdAt: '', updatedAt: '',
  });
  it('3 térmicas con DaView S → 3 licencias DAVANTIS-LC-S', () => {
    const l = budgetLines(project([thermal(1), thermal(2), thermal(3)], 'davantis-daview-s')).filter((x) => x.category === 'Analítica');
    expect(l).toHaveLength(1);
    expect(l[0].reference).toBe('DAVANTIS-LC-S');
    expect(l[0].units).toBe(3);
  });
  it('una cámara cambiada a DaView LR va en su propia línea', () => {
    const l = budgetLines(project([thermal(1), thermal(2, { analytics: { choice: 'davantis-daview-lr' } })], 'davantis-daview-s')).filter((x) => x.category === 'Analítica');
    expect(l.map((x) => [x.reference, x.units])).toEqual([['DAVANTIS-LC-S', 1], ['DAVANTIS-LC-LR', 1]]);
  });
  it('analítica elegida en una sola térmica: solo ella y su anticiega (·AC) llevan licencia', () => {
    const l = budgetLines(project([
      thermal(1, { analytics: { choice: 'davantis-daview-s' } }),
      thermal(9, { label: 'C1·AC', parentId: 'c1' }),
      thermal(2), thermal(3),
    ])).filter((x) => x.category === 'Analítica');
    expect(l.map((x) => [x.reference, x.units, x.cameras.join(',')])).toEqual([['DAVANTIS-LC-S', 2, 'C1,C1·AC']]);
  });
  it('sin analítica no hay líneas de licencias', () => {
    expect(budgetLines(project([thermal(1)])).filter((x) => x.category === 'Analítica')).toHaveLength(0);
  });
});
