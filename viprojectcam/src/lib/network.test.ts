import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import type { NetLink, NetNode, PlacedCamera, Project, Wall } from '../types';
import { analyzeNetwork, fresnelM } from './network';
import { budgetLines } from './budget';
import { GENERIC_ID, defaultGeneric } from './generic';
import { dest } from './geo';
import { areaM2, rectCorners, shapeMeasure } from './shapes';
import { parseNetProducts } from './netImport';

const O = { lat: 40, lng: -3 };
const cam = (n: number, at = O): PlacedCamera => ({ id: `c${n}`, label: `C${n}`, productId: GENERIC_ID, generic: defaultGeneric('visible'), position: at, bearingDeg: 0, heightM: 4 });
const node = (id: string, kind: NetNode['kind'], at = O, extra: Partial<NetNode> = {}): NetNode => ({ id, kind, label: id.toUpperCase(), position: at, productId: `GEN-${kind.toUpperCase()}`, heightM: 6, ...extra });
const link = (id: string, a: string, b: string, medium: NetLink['medium'], extra: Partial<NetLink> = {}): NetLink => ({ id, a, b, medium, ...extra });
const project = (devices: PlacedCamera[], nodes: NetNode[], links: NetLink[], walls: Wall[] = []): Project => ({
  id: 'p', name: 'P', type: 'perimetral', base: 'mapa', baseLayer: 'blanco', ownerId: 'u', shares: [],
  floors: [{ id: 'f', name: 'E', overlays: [], walls, devices, markups: [], nodes, links }], createdAt: '', updatedAt: '',
});

describe('red de comunicaciones', () => {
  it('UTP: longitud con holgura y aviso por encima de 90 m, error por encima de 100 m', () => {
    const p = project([cam(1, dest(O, 70, 90)), cam(2, dest(O, 95, 0))], [node('r', 'rack', O, { heightM: 1 })], [link('l1', 'c1', 'r', 'utp'), link('l2', 'c2', 'r', 'utp')]);
    const rep = analyzeNetwork(p);
    const l1 = rep.links.get('l1')!;
    expect(l1.cableM).toBeCloseTo(70 * 1.2 + 3, 0);
    expect(l1.issues.some((i) => i.level === 'aviso')).toBe(false);
    expect(rep.links.get('l2')!.issues.some((i) => i.level === 'error')).toBe(true);
    expect(rep.cable[0].meters).toBeCloseTo(l1.cableM + rep.links.get('l2')!.cableM, 3);
  });

  it('el tráfico de una cámara sube por todos los tramos hasta el rack', () => {
    const p = project([cam(1, dest(O, 30, 90))], [node('r', 'rack'), node('sw', 'switch', dest(O, 20, 90))], [link('a', 'c1', 'sw', 'utp'), link('b', 'sw', 'r', 'utp')]);
    const rep = analyzeNetwork(p);
    expect(rep.links.get('a')!.mbps).toBeGreaterThan(0);
    expect(rep.links.get('b')!.mbps).toBeCloseTo(rep.links.get('a')!.mbps, 6);
    expect(rep.issues.filter((i) => i.level === 'error')).toHaveLength(0);
  });

  it('sin rack: error de arquitectura; cámara sin tramo: aviso', () => {
    const p = project([cam(1), cam(2)], [node('sw', 'switch')], [link('a', 'c1', 'sw', 'utp')]);
    const rep = analyzeNetwork(p);
    expect(rep.issues.some((i) => /Falta el rack/.test(i.text))).toBe(true);
    expect(rep.unconnected.map((c) => c.label)).toEqual(['C2']);
  });

  it('radioenlace: alcance de ficha, alcance práctico y haz', () => {
    const a = node('ra', 'radio', O, { productId: 'RG-EST310 V2' });
    const ok = node('rb', 'radio', dest(O, 600, 45), { productId: 'RG-EST310 V2' });
    const far = node('rc', 'radio', dest(O, 800, 45), { productId: 'RG-EST310 V2' });
    expect(analyzeNetwork(project([], [node('r', 'rack'), a, ok], [link('x', 'ra', 'rb', 'radio')])).links.get('x')!.issues).toHaveLength(0);
    const warn = analyzeNetwork(project([], [a, far], [link('x', 'ra', 'rc', 'radio')])).links.get('x')!;
    expect(warn.issues.some((i) => i.level === 'aviso' && /práctico/.test(i.text))).toBe(true);
    // orientada a mano 90° fuera: la otra radio queda fuera del haz de 60°
    const off = analyzeNetwork(project([], [{ ...a, bearingDeg: 135 }, ok], [link('x', 'ra', 'rb', 'radio')])).links.get('x')!;
    expect(off.issues.some((i) => /fuera del haz/.test(i.text))).toBe(true);
  });

  it('un puente punto a punto no admite dos enlaces; un muro alto corta la visión', () => {
    const a = node('ra', 'radio', O, { productId: 'RG-EST310 V2', heightM: 3 });
    const b = node('rb', 'radio', dest(O, 200, 0), { productId: 'RG-EST310 V2', heightM: 3 });
    const c = node('rc', 'radio', dest(O, 200, 20), { productId: 'RG-EST310 V2' });
    const rep = analyzeNetwork(project([], [a, b, c], [link('x', 'ra', 'rb', 'radio'), link('y', 'ra', 'rc', 'radio')]));
    expect(rep.issues.some((i) => /punto a punto/.test(i.text))).toBe(true);
    const wall: Wall = { id: 'w', a: dest(O, 100, 270), b: dest(O, 100, 90), heightM: 8, kind: 'muro' };
    wall.a = dest(wall.a, 100, 0); wall.b = dest(wall.b, 100, 0);
    const blocked = analyzeNetwork(project([], [a, b], [link('x', 'ra', 'rb', 'radio')], [wall])).links.get('x')!;
    expect(blocked.fresnelClear!).toBeLessThan(0);
  });

  it('zona de Fresnel: ~3,7 m en el centro de 1 km a 5,5 GHz', () => {
    expect(fresnelM(500, 500, 5.5)).toBeCloseTo(3.69, 1);
  });

  it('presupuesto: equipos por producto (kit de 2 = una caja por enlace) y metros de cable', () => {
    const p = project([cam(1, dest(O, 50, 90))], [node('r', 'rack'), node('ra', 'radio', O, { productId: 'RG-EST310 V2' }), node('rb', 'radio', dest(O, 300, 0), { productId: 'RG-EST310 V2' })],
      [link('x', 'ra', 'rb', 'radio'), link('a', 'c1', 'r', 'utp')]);
    const lines = budgetLines(p).filter((l) => l.category === 'Comunicaciones');
    expect(lines.find((l) => l.reference === 'RG-EST310 V2')!.units).toBe(1);
    expect(lines.find((l) => /UTP/.test(l.reference))!.units).toBe(Math.ceil(50 * 1.2 + 2));
  });
});

describe('figuras de dibujo', () => {
  it('área de un rectángulo de 20 × 10 m', () => {
    const b = dest(dest(O, 20, 90), 10, 0);
    expect(areaM2(rectCorners(O, b))).toBeCloseTo(200, 0);
    expect(shapeMeasure({ id: 'r', kind: 'rectangulo', points: [O, b] })!.text).toMatch(/200 m²/);
  });
  it('círculo de 10 m de radio', () => {
    expect(shapeMeasure({ id: 'c', kind: 'circulo', points: [O, dest(O, 10, 30)] })!.text).toMatch(/314 m²/);
  });
});

describe('importador de productos de red', () => {
  it('lee radios, antenas y switches, y avisa de los tipos desconocidos', () => {
    const ws = XLSX.utils.aoa_to_sheet([
      ['Tipo', 'Referencia', 'Marca', 'Descripción', 'Banda (GHz)', 'Distancia (m)', 'Apertura (°)', 'Modo (PtP/PtMP)', 'Máx. clientes', 'Kit de 2 (sí/no)'],
      ['Radio', 'X-5K', 'Marca', 'Puente 5 GHz', '5', '5000', '20', 'PtMP', 8, 'sí'],
      ['Switch', 'SW-8P', 'Marca', 'Switch 8 PoE'],
      ['Antena', 'ANT-1', 'Marca', 'Sectorial', '', '3000', '90'],
      ['Tostadora', 'T-1', 'Marca', '¿?'],
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'P');
    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    const r = parseNetProducts(buf);
    expect(r.products.map((p) => p.id)).toEqual(['X-5K', 'SW-8P', 'ANT-1']);
    expect(r.products[0].radio).toMatchObject({ ghz: 5.5, maxM: 5000, beamDeg: 20, mode: 'ptmp', maxCpe: 8 });
    expect(r.products[0].kit2).toBe(true);
    expect(r.products[2].antenna).toMatchObject({ maxM: 3000, beamDeg: 90 });
    expect(r.errors.some((e) => /Tostadora/.test(e))).toBe(true);
  });
});
