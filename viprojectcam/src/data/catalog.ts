import type { CameraProduct } from '../types';
import raw from './catalog.json';

export const CATALOG: CameraProduct[] = raw as CameraProduct[];

/** Marcas CCTV en el orden del árbol. Hikvision unifica Value, Pro y Solutions. */
export const BRANDS: { name: string; note?: string; pending?: boolean }[] = [
  { name: 'Hikvision', note: 'incl. Value, Pro y Solutions' },
  { name: 'EasyIP' },
  { name: 'Uniview' },
  { name: 'Safire Smart' },
  { name: 'Milesight' },
  { name: 'X-Security' },
  { name: 'Tertec', pending: true },
  { name: 'Sunell', pending: true },
  { name: 'VCA' },
  { name: 'Avigilon' },
  { name: 'Pelco' },
  { name: 'AJAX (CCTV)' },
];

/** Alias que se agrupan bajo una marca del árbol. */
const BRAND_ALIASES: Record<string, string> = {
  'Hikvision Value': 'Hikvision',
  'Hikvision Pro': 'Hikvision',
  'Hikvision Solutions': 'Hikvision',
};
export const brandOf = (p: CameraProduct) => BRAND_ALIASES[p.brand] ?? p.brand;

export const productById = (id: string) => CATALOG.find((p) => p.id === id);

export const CATEGORY_LABEL: Record<CameraProduct['category'], string> = {
  ip: 'Cámara IP',
  ptz: 'PTZ',
  termica: 'Térmica',
  lpr: 'LPR',
};

export const FORM_LABEL: Record<CameraProduct['form'], string> = {
  domo: 'Domo',
  bullet: 'Bullet',
  turret: 'Turret',
  ptz: 'PTZ',
  fisheye: 'Fisheye',
  otra: 'Otra',
};

/** Analítica (referencia para fase 2). */
export const ANALYTICS_REF = [
  { vendor: 'Davantis', product: 'DFUSION /3', sensor: 'termica 384x288', lensMm: 35, hfovDeg: 8, blindM: 39, detectPersonM: 320, conditions: 'persona 1,8 m, cámara a 4 m, ΔT 2 °C' },
  { vendor: 'Davantis', product: 'DFUSION /3 PRO', sensor: 'termica 640x512', lensMm: 100, hfovDeg: 6, blindM: 42, detectPersonM: 555 },
  { vendor: 'Davantis', product: 'DFUSION /3', sensor: 'visible', lensMm: 8, hfovDeg: 35, blindM: 10, detectPersonM: 62, conditions: 'cámara a 4 m' },
  { vendor: 'Xtralis', detectPersonM: null, note: 'pendiente de ficha' },
  { vendor: 'Videologic', detectPersonM: null, note: 'pendiente de ficha' },
];
