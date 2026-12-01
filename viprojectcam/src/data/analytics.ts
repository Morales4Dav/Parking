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

/**
 * Analíticas que distribuye Visiotech. Las que no tienen `ref` aparecen como «sin datos» hasta tener su ficha
 * (cámara de referencia + distancia de detección de persona). No se reutilizan datos de otros productos.
 */
export const ANALYTICS: AnalyticsProduct[] = [
  { id: 'davantis-daview-t', vendor: 'Davantis', product: 'Daview', kind: 'termica' },
  { id: 'davantis-daview-v', vendor: 'Davantis', product: 'Daview (visible)', kind: 'visible' },
  { id: 'xtralis-t', vendor: 'Xtralis', product: 'Pendiente de ficha', kind: 'termica' },
  { id: 'videologic-t', vendor: 'Videologic', product: 'Pendiente de ficha', kind: 'termica' },
];

/** Ids antiguos (DFUSION, que no se distribuye) → Daview, para proyectos guardados antes del cambio. */
const RENAMED: Record<string, string> = {
  'davantis-dfusion3-t': 'davantis-daview-t',
  'davantis-dfusion3pro-t': 'davantis-daview-t',
  'davantis-dfusion3-v': 'davantis-daview-v',
};

export const analyticsById = (id?: string, list: AnalyticsProduct[] = ANALYTICS) => {
  const key = id && RENAMED[id] ? RENAMED[id] : id;
  return list.find((a) => a.id === key);
};
export const analyticsLabel = (a: AnalyticsProduct) => `${a.vendor} ${a.product}`;
