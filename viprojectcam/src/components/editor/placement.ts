import type { Floor, LatLng, PlacedCamera, Project } from '../../types';
import { productById } from '../../data/catalog';
import { GENERIC_ID, defaultGeneric } from '../../lib/generic';

/** Inclinación con la que se coloca toda cámara nueva (grados bajo la horizontal). */
export const DEFAULT_TILT_DEG = 5;

/** Cámara nueva con valores por defecto, o un mensaje si no se puede colocar. */
export function defaultCamera(productId: string, position: LatLng, project: Project, floor: Floor): Omit<PlacedCamera, 'id' | 'label'> | string {
  if (project.base === 'plano' && !floor.overlays.some((o) => o.calibration)) {
    return 'Proyecto sobre plano: sube el plano y calíbralo con una cota real antes de colocar cámaras.';
  }
  // Cámara genérica: «GENERICA:visible», «GENERICA:termica» o «GENERICA:biespectro»
  if (productId.startsWith(GENERIC_ID)) {
    const kind = productId.endsWith('termica') ? 'termica' : productId.endsWith('biespectro') ? 'biespectro' : 'visible';
    return { productId: GENERIC_ID, generic: defaultGeneric(kind), position, bearingDeg: 0, heightM: kind === 'visible' ? 3.5 : 4, tiltDeg: DEFAULT_TILT_DEG, tiltAuto: false, tiltLimited: true };
  }
  const p = productById(productId);
  if (!p) return 'Producto no encontrado en el catálogo';
  return {
    productId,
    position,
    bearingDeg: 0,
    heightM: p.category === 'termica' ? 4 : 3.5,
    // Todas empiezan 5° por debajo de la horizontal; el usuario la baja hasta la máxima útil
    tiltDeg: p.category === 'ptz' ? undefined : DEFAULT_TILT_DEG,
    tiltAuto: false,
    tiltLimited: true,
    focalMm: p.lens.minMm,
  };
}
