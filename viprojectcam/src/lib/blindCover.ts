import type { PlacedCamera } from '../types';
import { productById, productFor } from '../data/catalog';
import { cameraOptics } from './optics';
import type { GenericSpec } from './generic';

/**
 * Cierre del ángulo ciego de una térmica: una térmica corta (ThermTec HM203, 256×192, 3,2 mm) en el mismo
 * poste, girada 90° (modo pasillo) y muy inclinada, para ver desde el pie del poste hasta donde empieza
 * a ver la térmica principal.
 */
export const BLIND_COVER_REF = 'THERMTEC-HM203';
const FALLBACK: GenericSpec = {
  kind: 'termica', form: 'bullet', w: 256, h: 192, sensor: '12 µm', lensMinMm: 3.2, lensMaxMm: 3.2,
  hfovMinDeg: 50, thermal: { w: 256, h: 192, pitchUm: 12 },
};

/** Solape con la principal: se cubre hasta un 15 % más allá de su zona ciega (y al menos 1 m). */
export const coverTargetM = (parentBlindM: number) => parentBlindM * 1.15 + 1;

/**
 * Inclinación de la cámara del ángulo ciego: el borde superior de la imagen llega a `needM`; si con eso el
 * borde inferior pasa de la vertical, se apunta para que el inferior mire al pie del poste (ciega = 0).
 */
export function coverTiltDeg(heightM: number, vfovDeg: number, needM: number) {
  const upper = (Math.atan(heightM / Math.max(needM, 0.1)) * 180) / Math.PI;
  return upper + vfovDeg >= 90 ? 90 - vfovDeg / 2 : upper + vfovDeg / 2;
}

const isThermalCam = (c: PlacedCamera) => productFor(c)?.category === 'termica';

/**
 * Sincroniza las cámaras de ángulo ciego con sus principales: crea las que faltan, borra las huérfanas y
 * les copia poste, altura y orientación. Devuelve la lista nueva (o la misma si no cambia nada).
 */
export function syncBlindCovers(devices: PlacedCamera[], newId: () => string): PlacedCamera[] {
  let changed = false;
  const byId = new Map(devices.map((d) => [d.id, d]));
  const out: PlacedCamera[] = [];
  const covered = new Set<string>();
  for (const d of devices) {
    if (!d.parentId) {
      out.push(d);
      continue;
    }
    const parent = byId.get(d.parentId);
    if (!parent || !parent.blindCover || !isThermalCam(parent) || covered.has(parent.id)) {
      changed = true;
      continue;
    }
    covered.add(parent.id);
    const next = place(d, parent);
    if (next !== d) changed = true;
    out.push(next);
  }
  for (const p of devices) {
    if (p.parentId || !p.blindCover || covered.has(p.id) || !isThermalCam(p)) continue;
    const inCatalog = !!productById(BLIND_COVER_REF);
    const child: PlacedCamera = {
      id: newId(),
      label: `${p.label}·AC`,
      productId: inCatalog ? BLIND_COVER_REF : 'GENERICA',
      ...(inCatalog ? {} : { generic: FALLBACK }),
      parentId: p.id,
      position: p.position,
      bearingDeg: p.bearingDeg,
      heightM: p.heightM,
      corridor: true,
      tiltAuto: false,
      analytics: undefined,
    };
    out.push(place(child, p));
    changed = true;
  }
  return changed ? out : devices;
}

function place(child: PlacedCamera, parent: PlacedCamera): PlacedCamera {
  const pp = productFor(parent);
  const cp = productFor(child);
  if (!pp || !cp) return child;
  const parentBlind = cameraOptics(pp, parent).blindM;
  const base = { ...child, position: parent.position, bearingDeg: parent.bearingDeg, heightM: parent.heightM, corridor: true, tiltAuto: false, locked: parent.locked };
  const vfov = cameraOptics(cp, { ...base, tiltDeg: 0 }).vfovDeg;
  const tiltDeg = Math.round(coverTiltDeg(parent.heightM, vfov, coverTargetM(parentBlind)) * 10) / 10;
  const same =
    child.position === parent.position && child.bearingDeg === parent.bearingDeg && child.heightM === parent.heightM &&
    child.tiltDeg === tiltDeg && child.corridor && child.tiltAuto === false && child.locked === parent.locked;
  return same ? child : { ...base, tiltDeg };
}
