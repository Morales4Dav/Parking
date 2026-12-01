/**
 * Analíticas para TÉRMICAS (de momento solo se configuran en térmicas).
 * Tabla de distancias facilitada por Visiotech (fichas de Davantis y Videologic): cada fila es una
 * térmica concreta (focal, resolución, tamaño de píxel) y su alcance de detección de persona
 * (y de vehículo, si lo dan) con la cámara a 4 m.
 * La zona ciega no se toma de la tabla: la calcula la app con la altura y la inclinación reales.
 */
export type AnalyticsKind = 'termica' | 'visible';

export interface AnalyticsRow {
  lensMm: number;
  w: number;
  h: number;
  pitchUm: number;
  personM: number;
  vehicleM?: number;
  /** Zona ciega de la ficha (solo informativa). */
  blindM?: number;
}

export interface AnalyticsProduct {
  id: string;
  vendor: string;
  product: string;
  kind: AnalyticsKind;
  rows: AnalyticsRow[];
  conditions?: string;
  /** Nota sobre los datos (supuestos confirmados con Visiotech, etc.). */
  note?: string;
  /**
   * Cómo se presupuesta (referencias de la web de Visiotech):
   * - porCanal: una licencia por cámara.
   * - servidor: equipos con licencias incluidas; se eligen los mínimos que cubran los canales.
   */
  licencia?: { porCanal?: { ref: string; desc: string }; servidor?: { ref: string; canales: number; desc: string }[] };
}

const r = (lensMm: number, res: string, pitchUm: number, personM: number, blindM?: number, vehicleM?: number): AnalyticsRow => {
  const [w, h] = res.split('x').map(Number);
  return { lensMm, w, h, pitchUm, personM, blindM, vehicleM };
};

export const ANALYTICS: AnalyticsProduct[] = [
  {
    id: 'davantis-daview-s', vendor: 'Davantis', product: 'DaView S', kind: 'termica', conditions: 'cámara a 4 m',
    licencia: { porCanal: { ref: 'DAVANTIS-LC-S', desc: 'Licencia Davantis Daview S · 1 canal de vídeo' } },
    rows: [
      r(7, '384x288', 12, 70, 7), r(9, '640x480', 17, 65, 3), r(10, '640x480', 17, 70, 3), r(10, '384x288', 12, 100, 11),
      r(13, '400x300', 17, 100, 8), r(13, '640x480', 17, 110, 5), r(15, '640x512', 17, 120, 7), r(15, '384x288', 12, 155, 17),
      r(17, '384x288', 12, 175, 18), r(19, '400x300', 17, 140, 15), r(19, '640x480', 17, 145, 9), r(24, '384x288', 12, 235, 26),
      r(25, '400x300', 17, 180, 18), r(25, '640x480', 17, 180, 12), r(25, '640x512', 17, 185, 11), r(25, '384x288', 12, 245, 29),
      r(35, '400x300', 17, 240, 16), r(35, '640x480', 17, 240, 17), r(35, '384x288', 12, 320, 39),
    ],
  },
  {
    id: 'davantis-daview-lr', vendor: 'Davantis', product: 'DaView LR', kind: 'termica', conditions: 'cámara a 4 m',
    licencia: { porCanal: { ref: 'DAVANTIS-LC-LR', desc: 'Licencia Davantis Daview LR · 1 canal de vídeo' } },
    rows: [
      r(17, '384x288', 12, 220, 19), r(19, '400x300', 17, 180, 15), r(19, '640x480', 17, 185, 9), r(25, '640x512', 17, 230, 11),
      r(25, '384x288', 12, 300, 29), r(35, '640x512', 17, 300, 15), r(35, '384x288', 12, 390, 39), r(50, '640x512', 17, 395, 23),
      r(60, '640x480', 17, 445, 29), r(75, '640x512', 17, 505, 31), r(100, '640x512', 17, 555, 42),
    ],
  },
  {
    id: 'videologic-vl-nano', vendor: 'Videologic', product: 'VL-NANO', kind: 'termica',
    licencia: {
      servidor: [
        { ref: 'VA-VLN-IA08', canales: 8, desc: 'Servidor Videologic VLN-IA08 · 8 licencias IA incluidas' },
        { ref: 'VA-VLN-IA06', canales: 6, desc: 'Servidor Videologic VLN-IA06 · 6 licencias IA incluidas' },
        { ref: 'VA-VLN-IA04', canales: 4, desc: 'Servidor Videologic VLN-IA04 · 4 licencias IA incluidas' },
        { ref: 'VA-VLN-IA02', canales: 2, desc: 'Servidor Videologic VLN-IA02 · 2 licencias IA incluidas' },
      ],
    },
    note: 'Medida con térmica 384 × 288 de 12 µm (confirmado por Visiotech).',
    rows: [
      r(7, '384x288', 12, 75, 5, 95), r(13, '384x288', 12, 150, 9, 200), r(19, '384x288', 12, 190, 12, 265),
      r(35, '384x288', 12, 350, 22, 490), r(50, '384x288', 12, 450, 32, 650),
    ],
  },
];

/**
 * Datos de analítica en cámaras VISIBLES (tabla de Visiotech). Aún no se usan: de momento la analítica
 * solo se configura en térmicas. Distancia de persona con la cámara a 4 m.
 */
export const VISIBLE_ANALYTICS_TABLE = [
  { vendor: 'Davantis', product: 'DaView S', lensMm: 3, sensor: '1/3"', personM: 27 },
  { vendor: 'Davantis', product: 'DaView S', lensMm: 8, sensor: '1/3"', personM: 62 },
  { vendor: 'Davantis', product: 'DaView S', lensMm: 15, sensor: '1/3"', personM: 70 },
  { vendor: 'Davantis', product: 'DaView LR', lensMm: 15, sensor: '1/3"', personM: 113 },
  { vendor: 'Davantis', product: 'DaView LR', lensMm: 17, sensor: '1/3"', personM: 128 },
  { vendor: 'Videologic', product: 'VL-NANO', lensMm: 6, personM: 36, vehicleM: 55, blindM: 7 },
  { vendor: 'Videologic', product: 'VL-NANO', lensMm: 8, personM: 50, vehicleM: 73, blindM: 10 },
  { vendor: 'Videologic', product: 'VL-NANO', lensMm: 12, personM: 72, vehicleM: 110, blindM: 14 },
  { vendor: 'Videologic', product: 'VL-NANO', lensMm: 16, personM: 96, vehicleM: 146, blindM: 18 },
  { vendor: 'Videologic', product: 'VL-NANO', lensMm: 25, personM: 150, vehicleM: 230, blindM: 28 },
];

/** Ids antiguos → actuales, para proyectos guardados antes de los cambios. */
const RENAMED: Record<string, string> = {
  'davantis-dfusion3-t': 'davantis-daview-s',
  'davantis-dfusion3pro-t': 'davantis-daview-lr',
  'davantis-daview-t': 'davantis-daview-s',
};

export const analyticsById = (id?: string, list: AnalyticsProduct[] = ANALYTICS) => {
  const key = id && RENAMED[id] ? RENAMED[id] : id;
  return list.find((a) => a.id === key);
};
export const analyticsLabel = (a: AnalyticsProduct) => `${a.vendor} ${a.product}`;
