import type { CameraProduct, PlacedCamera } from '../types';
import { genericProduct } from '../lib/generic';
import seed from './specs-verified.json';

import embedded from 'virtual:embedded-catalog';

/**
 * Catálogo:
 * - modo local (HTML único / desarrollo): catalog.local.json embebido si existe; si no, el de prueba.
 * - modo servidor: se descarga de /api/catalog tras iniciar sesión (setCatalog); nunca va en el JS público.
 */
export let CATALOG: CameraProduct[] = (embedded ?? seed) as unknown as CameraProduct[];
/** En modo servidor el catálogo llega tras iniciar sesión: hasta entonces no se cuenta. */
let state: 'pendiente' | 'ok' | 'vacio' = typeof __SERVER__ !== 'undefined' && __SERVER__ ? 'pendiente' : 'ok';
export function setCatalog(list: CameraProduct[]) {
  CATALOG = list.length ? list : (seed as unknown as CameraProduct[]);
  state = list.length ? 'ok' : 'vacio';
}

/** Marcas CCTV en el orden del árbol. Hikvision unifica Value, Pro y Solutions. */
export const BRANDS: { name: string; note?: string; pending?: boolean }[] = [
  { name: 'Hikvision', note: 'incl. Value, Pro y Solutions' },
  { name: 'HiLook' },
  { name: 'EasyP' },
  { name: 'Uniview' },
  { name: 'Safire Smart' },
  { name: 'Milesight' },
  { name: 'X-Security' },
  { name: 'ThermTec' },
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
  AJAX: 'AJAX (CCTV)',
};
export const brandOf = (p: CameraProduct) => BRAND_ALIASES[p.brand] ?? p.brand;

export const productById = (id: string) => CATALOG.find((p) => p.id === id);

/** Producto de una cámara colocada: el del catálogo o el construido con sus datos si es genérica. */
export const productFor = (cam: Pick<PlacedCamera, 'productId' | 'generic'>) => (cam.generic ? genericProduct(cam.generic) : productById(cam.productId));

/** Referencia que se enseña al usuario (Uniview: la del fabricante; genéricas: «Cámara genérica»). */
export const refOf = (p: Pick<CameraProduct, 'id' | 'displayRef'>) => p.displayRef ?? p.id;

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

/** Versión visible en la app: fecha de generación y nº de cámaras (para no confundir descargas antiguas). */
export const buildLabel = () =>
  `Versión ${typeof __BUILD__ === 'string' ? __BUILD__ : 'desarrollo'}${state === 'ok' ? ` · ${CATALOG.length.toLocaleString('es-ES')} cámaras` : state === 'vacio' ? ' · sin catálogo en el servidor (solo cámaras de prueba)' : ''}`;
