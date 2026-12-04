import embedded from 'virtual:embedded-nvr';

/** Grabador del catálogo (sin precios): canales, ancho de banda de entrada y discos (de la web de Visiotech). */
export interface Nvr {
  id: string;
  brand: string;
  description?: string;
  status?: string;
  channels: number;
  inMbps?: number;
  hdd?: number;
  hddMaxTB?: number;
  maxMp?: number;
  poe?: number;
}

/** Modo local: nvr.local.json embebido; modo servidor: /api/nvr tras iniciar sesión. */
export let NVRS: Nvr[] = (embedded ?? []) as Nvr[];
export function setNvrs(list: Nvr[]) {
  NVRS = Array.isArray(list) ? list : [];
}
