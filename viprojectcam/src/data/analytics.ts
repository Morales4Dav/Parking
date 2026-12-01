/**
 * Analíticas externas. Cada una trae un dato de referencia del fabricante (cámara, lente y alcance de
 * detección de persona) del que se deduce su criterio: cuántos píxeles de alto necesita la persona.
 * Con ese criterio se calcula el alcance para cualquier cámara del plano.
 */
export type AnalyticsKind = 'termica' | 'visible';

export interface AnalyticsProduct {
  id: string;
  vendor: string;
  product: string;
  kind: AnalyticsKind;
  /** Referencia del fabricante de la analítica. Sin ella el producto aparece «pendiente de ficha». */
  ref?: {
    px?: number; // resolución horizontal de la cámara de referencia (térmica)
    hfovDeg: number;
    lensMm?: number;
    rangeM: number; // detección de persona
    blindM?: number;
    cameraHeightM?: number;
    conditions?: string;
  };
}

export const ANALYTICS: AnalyticsProduct[] = [
  {
    id: 'davantis-dfusion3-t', vendor: 'Davantis', product: 'DFUSION /3', kind: 'termica',
    ref: { px: 384, hfovDeg: 8, lensMm: 35, rangeM: 320, blindM: 39, cameraHeightM: 4, conditions: 'persona 1,8 m, cámara a 4 m, ΔT 2 °C' },
  },
  {
    id: 'davantis-dfusion3pro-t', vendor: 'Davantis', product: 'DFUSION /3 PRO', kind: 'termica',
    ref: { px: 640, hfovDeg: 6, lensMm: 100, rangeM: 555, blindM: 42 },
  },
  {
    id: 'davantis-dfusion3-v', vendor: 'Davantis', product: 'DFUSION /3 (visible)', kind: 'visible',
    ref: { hfovDeg: 35, lensMm: 8, rangeM: 62, blindM: 10, cameraHeightM: 4, conditions: 'cámara a 4 m' },
  },
  { id: 'xtralis-t', vendor: 'Xtralis', product: 'Pendiente de ficha', kind: 'termica' },
  { id: 'videologic-t', vendor: 'Videologic', product: 'Pendiente de ficha', kind: 'termica' },
];

export const analyticsById = (id?: string) => ANALYTICS.find((a) => a.id === id);
export const analyticsLabel = (a: AnalyticsProduct) => `${a.vendor} ${a.product}`;
