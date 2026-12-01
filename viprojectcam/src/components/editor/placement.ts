import type { Floor, LatLng, PlacedCamera, Project } from '../../types';
import { productById } from '../../data/catalog';
import { GENERIC_ID, defaultGeneric } from '../../lib/generic';

/** Cámara nueva con valores por defecto, o un mensaje si no se puede colocar. */
export function defaultCamera(productId: string, position: LatLng, project: Project, floor: Floor): Omit<PlacedCamera, 'id' | 'label'> | string {
  if (project.base === 'plano' && !floor.overlays.some((o) => o.calibration)) {
    return 'Proyecto sobre plano: sube el plano y calíbralo con una cota real antes de colocar cámaras.';
  }
  // Cámara genérica: «GENERICA:visible» o «GENERICA:termica»
  if (productId.startsWith(GENERIC_ID)) {
    const kind = productId.endsWith('termica') ? 'termica' : 'visible';
    return { productId: GENERIC_ID, generic: defaultGeneric(kind), position, bearingDeg: 0, heightM: kind === 'termica' ? 4 : 3.5, tiltDeg: 0, tiltAuto: true };
  }
  const p = productById(productId);
  if (!p) return 'Producto no encontrado en el catálogo';
  const tilt = p.category === 'ptz' ? undefined : p.category === 'termica' ? 8 : p.category === 'lpr' ? 20 : 25;
  return {
    productId,
    position,
    bearingDeg: 0,
    heightM: p.category === 'termica' ? 4 : 3.5,
    tiltDeg: tilt,
    tiltAuto: true,
    focalMm: p.lens.minMm,
  };
}
