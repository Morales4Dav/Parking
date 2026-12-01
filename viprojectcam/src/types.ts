export type ProjectType = 'generico' | 'cctv' | 'perimetral' | 'lpr';
export type BaseKind = 'mapa' | 'plano';
export type BaseLayer = 'mapa' | 'satelite' | 'plano' | 'blanco';
export type Source = 'ficha' | 'regla' | 'calculado';
export type LatLng = { lat: number; lng: number };
export type DORI = { I: number; R: number; O: number; D: number };

export interface User {
  id: string;
  name: string;
  email: string;
  role: 'admin' | 'comercial' | 'preventa' | 'invitado';
  teamId?: string;
}

export interface Team {
  id: string;
  name: string;
}

export interface Share {
  userId?: string;
  teamId?: string;
  permission: 'ver' | 'editar';
}

export interface Project {
  id: string;
  name: string;
  client?: string;
  type: ProjectType;
  base: BaseKind;
  baseLayer: BaseLayer;
  ownerId: string;
  shares: Share[];
  center?: { lat: number; lng: number; zoom: number };
  address?: string;
  floors: Floor[];
  /** Unidades editadas a mano en el presupuesto, por clave de línea. */
  budgetUnits?: Record<string, number>;
  /** Analítica que llevan por defecto las cámaras del proyecto (id de data/analytics.ts). */
  analytics?: { thermalId?: string; visibleId?: string };
  createdAt: string;
  updatedAt: string;
}

export interface Floor {
  id: string;
  name: string;
  overlays: PlanOverlay[];
  walls: Wall[];
  devices: PlacedCamera[];
  markups: Markup[];
}

export interface PlanOverlay {
  id: string;
  fileName: string;
  imageUrl: string;
  imageW: number;
  imageH: number;
  /** Esquina superior izquierda de la imagen. */
  anchor: LatLng;
  rotationDeg: number;
  metersPerPixel: number;
  opacity: number;
  locked: boolean;
  calibration?: { p1: [number, number]; p2: [number, number]; realMeters: number };
}

export interface Wall {
  id: string;
  a: LatLng;
  b: LatLng;
  heightM: number;
  kind: 'muro' | 'columna' | 'valla';
}

export interface Markup {
  id: string;
  kind: 'regla' | 'texto';
  points: LatLng[];
  text?: string;
}

export interface PlacedCamera {
  id: string;
  label: string;
  productId: string;
  position: LatLng;
  bearingDeg: number;
  heightM: number;
  tiltDeg?: number;
  /** Inclinación automática (por defecto): apunta a la distancia de detección. false = la fija el usuario. */
  tiltAuto?: boolean;
  focalMm?: number;
  hfovOverrideDeg?: number;
  targetDistanceM?: number;
  /**
   * Hasta dónde se dibuja el haz en el plano. Con `level` sigue a esa banda DORI aunque cambie el zoom
   * (p. ej. 'R' = solo hasta reconocimiento); con `m`, distancia fija. Vacío = alcance completo.
   */
  displayRange?: { level?: 'D' | 'O' | 'R' | 'I'; m?: number };
  /** Cámara genérica (fuera de catálogo): sus datos los escribe el usuario. productId = 'GENERICA'. */
  generic?: import('./lib/generic').GenericSpec;
  /** Rumbo del muñeco respecto al norte (por defecto, el de la cámara). */
  targetBearingDeg?: number;
  /**
   * Analítica de esta cámara. 'proyecto' (por defecto) = la que tenga el proyecto para su tipo;
   * 'ninguna'; 'manual' = alcance escrito a mano; o el id de una analítica de data/analytics.ts.
   */
  analytics?: { choice: 'proyecto' | 'ninguna' | 'manual' | string; manualRangeM?: number };
  notes?: string;
  locked?: boolean;
  color?: string;
}

export type Category = 'ip' | 'ptz' | 'termica' | 'lpr';

export interface CameraProduct {
  id: string;
  /** Referencia que se muestra si no es la de Visiotech (Uniview: la del fabricante, IPC…; genéricas). */
  displayRef?: string;
  /** Ref. del fabricante: uso interno para buscar specs en su web; NO se muestra en la app. */
  manufacturerRef?: string;
  /** Marca tal como la declara Visiotech (Atlas). */
  brand: string;
  family?: string;
  category: Category;
  form: 'domo' | 'bullet' | 'turret' | 'ptz' | 'fisheye' | 'otra';
  resolution: { mp: number; w: number; h: number };
  sensor: string;
  /** Ancho activo del sensor (mm). Si no viene, se deduce del tamaño de píxel o del formato. */
  sensorWidthMm?: number;
  /** Tamaño de píxel (µm): ancho = pxH · pitch. */
  pixelPitchUm?: number;
  lens: { type: 'fija' | 'varifocal' | 'motorizada'; minMm: number; maxMm: number };
  hfovDeg: { atMin: number; atMax?: number };
  vfovDeg?: { atMin: number; atMax?: number };
  irM?: number;
  dori?: { atMin: DORI; atMax?: DORI };
  thermal?: {
    w: number;
    h: number;
    pitchUm: number;
    johnson: { det: [number, number]; rec: [number, number]; ide: [number, number] };
    /** Distancias de detección con la analítica de la propia cámara (de su ficha), si se conocen. */
    cameraAnalytics?: { personM?: number; vehicleM?: number };
  };
  ip?: string;
  sources: Partial<Record<'resolution' | 'sensor' | 'lens' | 'hfov' | 'dori' | 'ir', Source>>;
  datasheetUrl?: string;
  imageUrl?: string;
  webUrl?: string;
  active: boolean;
  /** Descripción corta del maestro de Visiotech (columna Category del CATALOG). */
  description?: string;
  /** Estado en Odoo (Normal, Bajo pedido, En desarrollo…). */
  status?: string;
  /** Datos técnicos estimados que faltan por completar con Atlas o la ficha del fabricante. */
  specsPending?: string[];
  /** Ficha verificada que ya no está en el catálogo vivo. */
  notInCatalog?: boolean;
}
