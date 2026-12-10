import type { LinkMedium, NetKind } from '../types';

/**
 * Productos de comunicaciones. De momento: radioenlaces y antenas Reyee (fichas de la web de Visiotech)
 * y un genérico por cada tipo, que se sustituye por el producto concreto cuando lo tengamos en el catálogo.
 */
export interface RadioSpec {
  /** Banda de trabajo (GHz, centro) para la zona de Fresnel. */
  ghz: number;
  /** Distancia máxima de la ficha («condiciones ideales»), m. */
  maxM: number;
  /** Apertura horizontal del haz (°). */
  beamDeg: number;
  gainDbi?: number;
  /** Caudal nominal de radio (Mbps) y del puerto de red (100 o 1000). */
  phyMbps: number;
  portMbps: number;
  mode: 'ptp' | 'ptmp';
  /** Clientes (CPE) que admite como base. */
  maxCpe?: number;
  /** Necesita una antena externa (se elige en el nodo). */
  needsAntenna?: boolean;
  powerW?: number;
  poeOut?: number;
}

export interface NetProduct {
  id: string;
  brand: string;
  kind: NetKind | 'antena' | LinkMedium;
  name: string;
  generic?: boolean;
  /** Kit de dos unidades (puente punto a punto): una caja por enlace. */
  kit2?: boolean;
  radio?: RadioSpec;
  /** Antena: sustituye ganancia, haz y alcance de la radio que la lleva. */
  antenna?: { gainDbi: number; beamDeg: number; maxM: number };
  /** Puertos (switch) o unidades de rack, informativo. */
  note?: string;
}

const G = (kind: NetProduct['kind'], name: string, note?: string): NetProduct => ({ id: `GEN-${kind.toUpperCase()}`, brand: 'Genérico', kind, name, generic: true, note });

const BUILTIN: NetProduct[] = [
  G('rack', 'Rack de comunicaciones (a definir)', 'Centro de control: switch principal, grabador y SAI'),
  G('caja', 'Caja de comunicaciones exterior (a definir)', 'Estanca, en poste o fachada: switch, radio y protecciones'),
  G('switch', 'Switch PoE (a definir)'),
  G('radio', 'Radioenlace (a definir)'),
  G('utp', 'Cable UTP Cat6 exterior (a definir)'),
  G('fibra', 'Fibra óptica monomodo (a definir)'),
  {
    id: 'RG-EST100-E', brand: 'Reyee', kind: 'radio', kit2: true, name: 'Puente inalámbrico 2,4 GHz · 500 m · PtP (kit 2 uds.)',
    radio: { ghz: 2.44, maxM: 500, beamDeg: 70, gainDbi: 8, phyMbps: 300, portMbps: 100, mode: 'ptp', powerW: 5 },
  },
  {
    id: 'RG-EST310 V2', brand: 'Reyee', kind: 'radio', kit2: true, name: 'Puente inalámbrico 5 GHz · 1 km · PtP (kit 2 uds.)',
    radio: { ghz: 5.5, maxM: 1000, beamDeg: 60, gainDbi: 10, phyMbps: 867, portMbps: 100, mode: 'ptp' },
  },
  {
    id: 'RG-EST330F-P', brand: 'Reyee', kind: 'radio', name: 'Puente 5 GHz · 3 km · PtMP hasta 5 CPE · 2 PoE de salida',
    radio: { ghz: 5.5, maxM: 3000, beamDeg: 30, gainDbi: 13, phyMbps: 867, portMbps: 100, mode: 'ptmp', maxCpe: 5, powerW: 24.4, poeOut: 2 },
  },
  {
    id: 'RG-EST350G', brand: 'Reyee', kind: 'radio', name: 'Puente 5 GHz · 5 km · PtMP hasta 16 CPE · Gigabit',
    radio: { ghz: 5.5, maxM: 5000, beamDeg: 31, gainDbi: 16, phyMbps: 867, portMbps: 1000, mode: 'ptmp', maxCpe: 16, powerW: 12 },
  },
  {
    id: 'RG-EST450G', brand: 'Reyee', kind: 'radio', name: 'Estación base 5 GHz · sectorial 120° · hasta 16 CPE · Gigabit',
    radio: { ghz: 5.5, maxM: 5000, beamDeg: 120, gainDbi: 15, phyMbps: 867, portMbps: 1000, mode: 'ptmp', maxCpe: 16, powerW: 12 },
  },
  {
    id: 'RG-AirMetro460F', brand: 'Reyee', kind: 'radio', name: 'AirMetro 5 GHz · 15 km · 23 dBi · 9° · 100 Mbps',
    radio: { ghz: 5.5, maxM: 15000, beamDeg: 9, gainDbi: 23, phyMbps: 867, portMbps: 100, mode: 'ptmp', maxCpe: 32, powerW: 12 },
  },
  {
    id: 'RG-AirMetro460G', brand: 'Reyee', kind: 'radio', name: 'AirMetro 5 GHz · 15 km · 23 dBi · 9° · Gigabit',
    radio: { ghz: 5.5, maxM: 15000, beamDeg: 9, gainDbi: 23, phyMbps: 867, portMbps: 1000, mode: 'ptmp', maxCpe: 32, powerW: 12 },
  },
  {
    id: 'RG-AirMetro550G-B', brand: 'Reyee', kind: 'radio', name: 'AirMetro estación base 5 GHz · hasta 32 CPE · antena externa',
    radio: { ghz: 5.5, maxM: 10000, beamDeg: 90, phyMbps: 867, portMbps: 1000, mode: 'ptmp', maxCpe: 32, needsAntenna: true, powerW: 12 },
  },
  { id: 'RG-ANT13-360', brand: 'Reyee', kind: 'antena', name: 'Antena omnidireccional 13 dBi · 360° · 2 km', antenna: { gainDbi: 13, beamDeg: 360, maxM: 2000 } },
  { id: 'RG-ANT16S-120', brand: 'Reyee', kind: 'antena', name: 'Antena sectorial 16 dBi · 120° · 5 km', antenna: { gainDbi: 16, beamDeg: 120, maxM: 5000 } },
  { id: 'RG-ANT20S-90', brand: 'Reyee', kind: 'antena', name: 'Antena sectorial 20 dBi · 90° · 10 km', antenna: { gainDbi: 20, beamDeg: 90, maxM: 10000 } },
];

/**
 * Productos importados desde Excel (Administración): se añaden a los de serie y, si repiten referencia,
 * los sustituyen. En el servidor los guarda el administrador para todos; en local, este navegador.
 */
let custom: NetProduct[] = [];
let all: NetProduct[] = BUILTIN;
const LOCAL_KEY = 'viprojectcam-netproducts';
export function setCustomNetProducts(list: NetProduct[]) {
  custom = list.filter((p) => p && typeof p.id === 'string' && p.id && !p.id.startsWith('GEN-'));
  const ids = new Set(custom.map((p) => p.id));
  all = [...BUILTIN.filter((p) => !ids.has(p.id)), ...custom];
}
export const customNetProducts = () => custom;
export const NET_PRODUCTS_BUILTIN = BUILTIN;
/** En modo local (sin servidor) los importados viven en este navegador. */
export function loadLocalNetProducts() {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(LOCAL_KEY) : null;
    if (raw) setCustomNetProducts(JSON.parse(raw));
  } catch { /* sin almacenamiento */ }
}
export function saveLocalNetProducts(list: NetProduct[]) {
  setCustomNetProducts(list);
  try { localStorage.setItem(LOCAL_KEY, JSON.stringify(custom)); } catch { /* sin almacenamiento */ }
}

export const allNetProducts = () => all;
export const netProduct = (id?: string) => all.find((p) => p.id === id);
/** Genérico primero, luego por marca y referencia. */
export const netProductsOf = (kind: NetProduct['kind']) =>
  all.filter((p) => p.kind === kind).sort((a, b) => Number(!!b.generic) - Number(!!a.generic) || a.brand.localeCompare(b.brand) || a.id.localeCompare(b.id));
export const genericOf = (kind: NetProduct['kind']) => `GEN-${kind.toUpperCase()}`;

export const NET_KIND_LABEL: Record<NetKind, string> = {
  rack: 'Rack de comunicaciones',
  caja: 'Caja exterior',
  switch: 'Switch',
  radio: 'Radioenlace',
};
export const NET_KIND_PREFIX: Record<NetKind, string> = { rack: 'R', caja: 'CX', switch: 'SW', radio: 'RE' };
export const MEDIUM_LABEL: Record<LinkMedium, string> = { utp: 'Cable UTP', fibra: 'Fibra óptica', radio: 'Radioenlace' };
export const MEDIUM_COLOR: Record<LinkMedium, string> = { utp: '#334155', fibra: '#ea580c', radio: '#7c3aed' };
