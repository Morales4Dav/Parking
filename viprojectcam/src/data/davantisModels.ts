/**
 * Tabla oficial de Davantis por modelo de cámara (DISTANCIAS_Y_DATOS_CAMARAS, cámara a 4 m):
 * [distancia máxima de detección, distancia ciega] para DaView S (DFUSION) y DaView LR (DFUSIONPRO).
 * Solo se aplica a las térmicas que aparecen en ese documento.
 */
export interface DavantisModel { lensMm: number; w: number; pitchUm: number; hfovDeg: number; s: [number, number]; lr?: [number, number] }

export const DAVANTIS_MODELS: Record<string, DavantisModel> = {
  'HM307': { lensMm: 7, w: 384, pitchUm: 12, hfovDeg: 36, s: [70, 7], lr: [95, 8] },
  'HM310': { lensMm: 10, w: 384, pitchUm: 12, hfovDeg: 26, s: [100, 11], lr: [140, 11] },
  'HM317': { lensMm: 17, w: 384, pitchUm: 12, hfovDeg: 15, s: [175, 18], lr: [220, 19] },
  'HM325': { lensMm: 25, w: 384, pitchUm: 12, hfovDeg: 11, s: [235, 26], lr: [290, 26] },
  'HM335': { lensMm: 35, w: 384, pitchUm: 12, hfovDeg: 8, s: [320, 39], lr: [390, 39] },
  'HM607': { lensMm: 7, w: 640, pitchUm: 12, hfovDeg: 57, s: [75, 4], lr: [105, 4] },
  'HM610': { lensMm: 10, w: 640, pitchUm: 12, hfovDeg: 42, s: [105, 7], lr: [145, 7] },
  'HM617': { lensMm: 17, w: 640, pitchUm: 12, hfovDeg: 25, s: [175, 12], lr: [220, 12] },
  'HM625': { lensMm: 25, w: 640, pitchUm: 12, hfovDeg: 17, s: [245, 17], lr: [305, 17] },
  'HM635': { lensMm: 35, w: 640, pitchUm: 12, hfovDeg: 13, s: [320, 24], lr: [390, 24] },
  'SN-TPC4201KT/F(III)-8': { lensMm: 8, w: 400, pitchUm: 17, hfovDeg: 46, s: [60, 6], lr: [75, 6] },
  'SN-TPC4201KT/F(III)-15': { lensMm: 15, w: 400, pitchUm: 17, hfovDeg: 26, s: [110, 11], lr: [145, 11] },
  'SN-TPC4201KT/F(III)-25': { lensMm: 25, w: 400, pitchUm: 17, hfovDeg: 15, s: [180, 18], lr: [225, 19] },
  'SN-TPC4201KT/F(III)-35': { lensMm: 35, w: 400, pitchUm: 17, hfovDeg: 11, s: [240, 26], lr: [300, 26] },
  'SN-TPC4201KT/F(III)-50': { lensMm: 50, w: 400, pitchUm: 17, hfovDeg: 8, s: [325, 39], lr: [395, 39] },
  'DS-2TD2138-7': { lensMm: 7, w: 384, pitchUm: 12, hfovDeg: 36, s: [70, 7], lr: [95, 8] },
  'DS-2TD2138-10': { lensMm: 10, w: 384, pitchUm: 12, hfovDeg: 26, s: [100, 11], lr: [140, 11] },
  'DS-2TD2138-15': { lensMm: 15, w: 384, pitchUm: 12, hfovDeg: 17, s: [155, 17], lr: [195, 17] },
  'DS-2TD2138-25': { lensMm: 25, w: 384, pitchUm: 12, hfovDeg: 11, s: [245, 29], lr: [300, 29] },
  'DS-2TD2138-35': { lensMm: 35, w: 384, pitchUm: 12, hfovDeg: 8, s: [320, 39], lr: [390, 39] },
  'DS-2TD2628-3': { lensMm: 4, w: 256, pitchUm: 12, hfovDeg: 42, s: [40, 6], lr: [50, 6] },
  'DS-2TD2628-7': { lensMm: 7, w: 256, pitchUm: 12, hfovDeg: 25, s: [65, 11], lr: [90, 11] },
  'DS-2TD1228-2': { lensMm: 2, w: 256, pitchUm: 12, hfovDeg: 75, s: [25, 2] },
  'DS-2TD2628-10': { lensMm: 10, w: 256, pitchUm: 12, hfovDeg: 17, s: [100, 16], lr: [135, 16] },
  'SN-TPC2553DRT-F03': { lensMm: 4, w: 256, pitchUm: 12, hfovDeg: 42, s: [40, 6], lr: [50, 6] },
  'SN-TPC2553DRT-F07': { lensMm: 7, w: 256, pitchUm: 12, hfovDeg: 25, s: [65, 11], lr: [90, 11] },
  'SN-TPC2553DRT-F10': { lensMm: 10, w: 256, pitchUm: 12, hfovDeg: 17, s: [100, 16], lr: [135, 16] },
  'HM204': { lensMm: 4, w: 256, pitchUm: 12, hfovDeg: 54, s: [30, 4] },
  'HM207': { lensMm: 7, w: 256, pitchUm: 12, hfovDeg: 25, s: [65, 11] },
  'HM210': { lensMm: 10, w: 256, pitchUm: 12, hfovDeg: 17, s: [100, 16] },
  'HM-TD2638-4': { lensMm: 4, w: 384, pitchUm: 12, hfovDeg: 60, s: [45, 4], lr: [55, 4] },
  'HM-TD2638-8': { lensMm: 8, w: 384, pitchUm: 12, hfovDeg: 32, s: [80, 9], lr: [105, 9] },
  'HM-TD2638-15': { lensMm: 15, w: 384, pitchUm: 12, hfovDeg: 17, s: [155, 17], lr: [195, 17] },
  'HM-TD2638-25': { lensMm: 25, w: 384, pitchUm: 12, hfovDeg: 11, s: [245, 29], lr: [300, 29] },
  'HM-TD2638-35': { lensMm: 35, w: 384, pitchUm: 12, hfovDeg: 8, s: [320, 39], lr: [390, 39] },
};

/** Clave del documento de Davantis para una referencia del catálogo (o undefined si no aparece). */
export function davantisKey(ref: string): string | undefined {
  let k = ref.toUpperCase().trim();
  k = k.replace(/^(THERMTEC-|TH-)/, '');
  k = k.replace(/^(HM\d{3})X$/, '$1');
  k = k.replace(/^DS-2TD2628T-/, 'DS-2TD2628-');
  k = k.replace(/\/(QA|QY|GLT|G0|T1Y)(\/.*)?$/, '').replace(/\/(QA|QY)(\/.*)?$/, '');
  return DAVANTIS_MODELS[k] ? k : undefined;
}
