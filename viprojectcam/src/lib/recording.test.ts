import { describe, expect, it } from 'vitest';
import { codecsFor, disksFor, planRecording, seriesOf, storageTB } from './recording';
import type { Nvr } from '../data/nvr';
import type { PlacedCamera, Project } from '../types';
import { GENERIC_ID, defaultGeneric } from './generic';
import { davantisKey } from '../data/davantisModels';

describe('grabación', () => {
  it('30 días a 4 Mbps ≈ 1,3 TB', () => expect(storageTB(4, 30)).toBeCloseTo(1.296, 2));
  it('discos: menos discos primero, luego el más pequeño', () => {
    expect(disksFor(5, { hdd: 2, hddMaxTB: 16 })).toEqual({ n: 1, sizeTB: 6 });
    expect(disksFor(20, { hdd: 2, hddMaxTB: 10 })).toEqual({ n: 2, sizeTB: 10 });
    expect(disksFor(30, { hdd: 1, hddMaxTB: 16 })).toBeNull();
  });
  it('el máximo por bahía de la ficha manda: 12 TB con bahías de 10 TB → 2 × 6 TB', () => {
    expect(disksFor(12, { hdd: 2, hddMaxTB: 10 })).toEqual({ n: 2, sizeTB: 6 });
    expect(disksFor(12, { hdd: 1, hddMaxTB: 10 })).toBeNull();
    expect(disksFor(12, { hdd: 1, hddMaxTB: 16 })).toEqual({ n: 1, sizeTB: 12 });
  });
  it('series de los grabadores', () => {
    expect(seriesOf({ id: 'UV-NVR501-08B', brand: 'Uniview' })).toBe('Serie 5');
    expect(seriesOf({ id: 'UV-NVR302-16B-IQ', brand: 'Uniview' })).toBe('Serie 3');
    expect(seriesOf({ id: 'UV-NVR-116S3', brand: 'Uniview' })).toBe('Uniarch');
    expect(seriesOf({ id: 'DS-7616NI-Q2', brand: 'Hikvision' })).toBe('DS-76xx');
  });
});

describe('plan de grabación', () => {
  const list: Nvr[] = [
    { id: 'UV-NVR501-08B', brand: 'Uniview', channels: 8, inMbps: 80, hdd: 1, hddMaxTB: 16 },
    { id: 'UV-NVR502-08B-P8', brand: 'Uniview', channels: 8, inMbps: 320, hdd: 2, hddMaxTB: 16 },
    { id: 'UV-NVR502-16B', brand: 'Uniview', channels: 16, inMbps: 320, hdd: 2, hddMaxTB: 10 },
    { id: 'UV-NVR301-08S3', brand: 'Uniview', channels: 8, inMbps: 64, hdd: 1, hddMaxTB: 6 },
    { id: 'DS-7608NI-Q1', brand: 'Hikvision', channels: 8, inMbps: 80, hdd: 1, hddMaxTB: 10 },
  ];
  const cam = (n: number, extra: Partial<PlacedCamera> = {}): PlacedCamera => ({
    id: `c${n}`, label: `C${n}`, productId: GENERIC_ID, generic: defaultGeneric('visible'), position: { lat: 40, lng: -3 }, bearingDeg: 0, heightM: 4, ...extra,
  });
  const project = (devices: PlacedCamera[], recording?: Project['recording']): Project => ({
    id: 'p', name: 'P', type: 'perimetral', base: 'mapa', baseLayer: 'satelite', ownerId: 'u', shares: [],
    floors: [{ id: 'f', name: 'E', overlays: [], walls: [], devices, markups: [] }], recording, createdAt: '', updatedAt: '',
  });
  it('por defecto Uniview serie 5, el más ajustado que cubre canales y disco', () => {
    const plan = planRecording(project([cam(1), cam(2), cam(3)]), list);
    expect(plan.brand).toBe('Uniview');
    expect(plan.series).toBe('Serie 5');
    expect(plan.channels).toBe(3);
    expect(plan.chosen!.nvr.id).toBe('UV-NVR501-08B');
    expect(plan.chosen!.disks.n * plan.chosen!.disks.sizeTB).toBeGreaterThanOrEqual(plan.storageTB);
  });
  it('si no cabe en una bahía, pasa a un grabador de 2 bahías', () => {
    const plan = planRecording(project([1, 2, 3, 4, 5, 6].map((n) => cam(n)), { days: 90, codec: 'H.264' }), list);
    expect(plan.storageTB).toBeGreaterThan(16);
    expect(plan.chosen!.nvr.hdd).toBe(2);
    expect(plan.chosen!.disks.n).toBe(2);
  });
  it('más de 8 canales: grabador de 16', () => {
    const plan = planRecording(project([1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => cam(n))), list);
    expect(plan.chosen!.nvr.channels).toBe(16);
  });
  it('marca elegida, códecs de la marca y grabador elegido a mano', () => {
    const hik = planRecording(project([cam(1)], { brand: 'Hikvision', codec: 'U-Code' }), list);
    expect(hik.chosen!.nvr.id).toBe('DS-7608NI-Q1');
    expect(hik.codec).toBe('H.265'); // U-Code es de Uniview
    expect(codecsFor('Uniview')).toContain('U-Code');
    const manual = planRecording(project([cam(1)], { nvrId: 'UV-NVR502-08B-P8' }), list);
    expect(manual.chosen!.nvr.id).toBe('UV-NVR502-08B-P8');
  });
});

describe('Davantis por modelo', () => {
  it('reconoce las referencias del catálogo', () => {
    expect(davantisKey('TH-HM317X')).toBe('HM317');
    expect(davantisKey('THERMTEC-HM610')).toBe('HM610');
    expect(davantisKey('DS-2TD2628-7/QA/GLT')).toBe('DS-2TD2628-7');
    expect(davantisKey('DS-2TD2628T-3/QA')).toBe('DS-2TD2628-3');
    expect(davantisKey('SN-TPC2553DRT-F07')).toBe('SN-TPC2553DRT-F07');
    expect(davantisKey('THERMTEC-HM203')).toBeUndefined();
    expect(davantisKey('DS-2TD2138-4/QY')).toBeUndefined();
  });
});
