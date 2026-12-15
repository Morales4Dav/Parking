import type { CameraAccessory, CameraProduct, MountOn, PlacedCamera } from '../types';

export const MOUNT_LABEL: Record<MountOn, string> = { poste: 'Poste', esquina: 'Esquina', pared: 'Pared', techo: 'Techo' };
export const ACC_LABEL: Record<CameraAccessory['t'], string> = {
  caja: 'Caja de conexiones', pared: 'Soporte de pared', techo: 'Soporte de techo', poste: 'Soporte de poste', esquina: 'Soporte de esquina', otros: 'Otro soporte',
};
/** Postes de Visiotech (solo estos tres, hasta 6 m). */
export const POLES: { id: string; heightM: number }[] = [
  { id: 'POLE-350-D', heightM: 3.5 },
  { id: 'POLE-450-D', heightM: 4.5 },
  { id: 'POLE-600-D', heightM: 6 },
];

/** Accesorios de la cámara que sirven para ese montaje (recomendados primero). */
export function accFor(p: CameraProduct, on: MountOn): CameraAccessory[] {
  const l = (p.acc ?? []).filter((a) => a.m.includes(on) || a.t === on);
  return [...l.filter((a) => a.rec), ...l.filter((a) => !a.rec)];
}

/**
 * Accesorios recomendados para un montaje: los marcados como recomendados en la web para ese
 * montaje y las piezas con las que se montan (si también valen para él). Si no hay ninguno
 * recomendado del tipo del montaje, el primero compatible.
 */
export function recommendedAcc(p: CameraProduct, on: MountOn): string[] {
  const l = accFor(p, on);
  const out = new Set(l.filter((a) => a.rec).map((a) => a.r));
  if (!l.some((a) => a.rec && a.t === on)) { const f = l.find((a) => a.t === on); if (f) out.add(f.r); }
  for (const a of l) if (out.has(a.r)) for (const w of a.w ?? []) if (l.some((x) => x.r === w)) out.add(w);
  return [...out];
}

/** Accesorios elegidos de una cámara (los recomendados si no ha tocado nada). */
export function chosenAcc(cam: PlacedCamera, p: CameraProduct): string[] {
  if (!cam.mount) return [];
  return cam.mount.acc ?? recommendedAcc(p, cam.mount.on);
}

/**
 * ¿Falta soporte? En poste y esquina hace falta un soporte de ese tipo; en pared y techo basta
 * con que haya algún accesorio (muchas cámaras se atornillan directas). Sin datos, también falta.
 */
export function missingMount(p: CameraProduct, on: MountOn): boolean {
  if (!p.acc) return true;
  const l = accFor(p, on);
  return on === 'poste' || on === 'esquina' ? !l.some((a) => a.t === on) : l.length === 0;
}
