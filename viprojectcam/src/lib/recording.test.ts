import { describe, expect, it } from 'vitest';
import { disksFor, recommendNvr, storageTB } from './recording';
import { davantisKey } from '../data/davantisModels';

describe('grabación', () => {
  it('30 días a 4 Mbps ≈ 1,3 TB', () => expect(storageTB(4, 30)).toBeCloseTo(1.296, 2));
  it('discos: menos discos primero, luego el más pequeño', () => {
    expect(disksFor(5, { hdd: 2, hddMaxTB: 16 })).toEqual({ n: 1, sizeTB: 6 });
    expect(disksFor(20, { hdd: 2, hddMaxTB: 10 })).toEqual({ n: 2, sizeTB: 10 });
    expect(disksFor(30, { hdd: 1, hddMaxTB: 16 })).toBeNull();
  });
  it('NVR más pequeño de la marca que cumple', () => {
    const list = [
      { id: 'A16', brand: 'X', channels: 16, inMbps: 160, hdd: 2, hddMaxTB: 16 },
      { id: 'A8', brand: 'X', channels: 8, inMbps: 80, hdd: 1, hddMaxTB: 16 },
      { id: 'A8b', brand: 'X', channels: 8, inMbps: 40, hdd: 1, hddMaxTB: 16 },
      { id: 'B4', brand: 'Y', channels: 4, inMbps: 80, hdd: 1 },
    ];
    expect(recommendNvr({ brand: 'X', channels: 6, mbps: 30, maxMp: 4, cams: [] }, 30, list).nvr!.id).toBe('A8b');
    expect(recommendNvr({ brand: 'X', channels: 6, mbps: 60, maxMp: 4, cams: [] }, 20, list).nvr!.id).toBe('A8');
    expect(recommendNvr({ brand: 'X', channels: 9, mbps: 60, maxMp: 4, cams: [] }, 30, list).nvr!.id).toBe('A16');
    expect(recommendNvr({ brand: 'Z', channels: 1, mbps: 4, maxMp: 4, cams: [] }, 30, list).nvr).toBeUndefined();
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
