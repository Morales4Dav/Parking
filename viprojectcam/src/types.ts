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

export type Codec = 'H.264' | 'H.264+' | 'H.265' | 'H.265+' | 'U-Code';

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
  /** Relieve del terreno (modelo de elevaciones) en proyectos sobre mapa. Por defecto, activado. */
  terrain?: boolean;
  /** Grabación: días que se guardan y códec (para el grabador y los discos). */
  /** Grabación: días, códec y grabador (marca, serie y, si se elige a mano, la referencia). */
  recording?: { days?: number; codec?: Codec; brand?: string; series?: string; nvrId?: string };
  /** Miniatura del plano del cliente (JPEG pequeño) para la tarjeta del proyecto. */
  thumb?: string;
  /** Plano del que se sacó la miniatura (para regenerarla si cambia). */
  thumbKey?: string;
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
  /** Comunicaciones: racks, cajas, switches y radioenlaces, y los tramos entre ellos y las cámaras. */
  nodes?: NetNode[];
  links?: NetLink[];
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
  /** regla y texto; dibujo libre: línea, polígono, rectángulo (2 esquinas) y círculo (centro y borde). */
  kind: 'regla' | 'texto' | 'linea' | 'poligono' | 'rectangulo' | 'circulo';
  points: LatLng[];
  text?: string;
  color?: string;
}

/** Nodo de la red de comunicaciones. */
export type NetKind = 'rack' | 'caja' | 'switch' | 'radio';
export interface NetNode {
  id: string;
  kind: NetKind;
  label: string;
  position: LatLng;
  /** Producto del catálogo de red (data/network.ts); «GEN-…» = genérico, a definir. */
  productId: string;
  /** Radio con antena externa (AirMetro550G-B): antena elegida. */
  antennaId?: string;
  /** Altura de montaje (mástil o poste), en m. */
  heightM: number;
  /** Orientación manual de una radio; si no, apunta sola a su pareja. */
  bearingDeg?: number;
  notes?: string;
}

/** Tramo de comunicaciones entre dos puntos (nodo o cámara). */
export type LinkMedium = 'utp' | 'fibra' | 'radio';
export interface NetLink {
  id: string;
  a: string;
  b: string;
  medium: LinkMedium;
  productId?: string;
  /** Holgura del recorrido real del cable sobre la línea recta (%). Por defecto 20. */
  slackPct?: number;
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
  /** Inclinación fija limitada a la máxima útil (la que aún llega a la distancia de detección). Cámaras nuevas: true. */
  tiltLimited?: boolean;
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
  /**
   * Ajustes de los canales extra de una cámara de 2 canales (índice = product.channels[i]):
   * orientación propia (tándem, domo doble), focal, inclinación u ocultarlo en el plano.
   */
  channels?: ChannelSetting[];
  /** Modo pasillo: imagen girada 90° (el ángulo vertical pasa a ser el ancho). */
  corridor?: boolean;
  /** Térmica: añade una térmica corta en modo pasillo para cerrar su zona ciega al pie del poste. */
  blindCover?: boolean;
  /** Cámara auxiliar de otra (la del ángulo ciego): va en su mismo poste y la mueve su principal. */
  parentId?: string;
  /**
   * Alimentación: PoE (por defecto, desde un switch PoE) o panel solar + batería. Con solar,
   * consumo medio de día y de noche escrito por el usuario (si no, el de la ficha) y kit elegido
   * (si no, el recomendado).
   */
  power?: { mode: 'poe' | 'solar'; dayW?: number; nightW?: number; kitId?: string };
  /**
   * Montaje: dónde va (poste, esquina, pared o techo), accesorios elegidos (si no, los
   * recomendados) y poste de Visiotech si va en poste.
   */
  mount?: { on: MountOn; acc?: string[]; pole?: string };
  notes?: string;
  locked?: boolean;
  color?: string;
}

export interface ChannelSetting {
  hidden?: boolean;
  displayRange?: { level?: 'D' | 'O' | 'R' | 'I'; m?: number };
  bearingDeg?: number;
  tiltDeg?: number;
  tiltAuto?: boolean;
  focalMm?: number;
}

/** Segundo canal (o tercero) de una cámara: tándem, bi-espectro, doble lente… */
export interface ChannelSpec {
  /** panoramica = lente fija de un PTZ tándem; visible = canal óptico de una térmica bi-espectro;
   *  ptz = lente PT de una cámara tándem; segunda = otra lente del mismo cuerpo. */
  kind: 'panoramica' | 'visible' | 'ptz' | 'segunda';
  /** Mira siempre hacia donde el canal 1 (bi-espectro, bullets de dos lentes) o se orienta aparte. */
  linked: boolean;
  ptz?: boolean;
  /** Orientación inicial respecto al canal 1 (p. ej. las 4 lentes de una PanoVu: 0/90/180/270°). */
  offsetDeg?: number;
  /** Inclinación fija (p. ej. 90° para la lente que mira hacia abajo de una multidireccional). */
  fixedTiltDeg?: number;
  resolution?: { mp: number; w: number; h: number };
  sensor?: string;
  lens?: { type: 'fija' | 'varifocal' | 'motorizada'; minMm: number; maxMm: number };
  hfovDeg?: { atMin: number; atMax?: number };
  vfovDeg?: { atMin: number; atMax?: number };
  dori?: { atMin: DORI; atMax?: DORI };
  irM?: number;
  pending?: string[];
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
  /** Foto pequeña del producto (THUMB de Atlas): nombre del fichero en el servidor y URL original. */
  thumb?: string;
  thumbSrc?: string;
  /** Lee matrículas aunque en el CATALOG no esté como LPR (dato de la web). */
  lpr?: boolean;
  /** Canales extra (cámaras que graban 2 canales). */
  channels?: ChannelSpec[];
  /** Consumo de la ficha web: máximo, sin IR (día), medio 24 h; y qué tensión admite. */
  power?: { maxW?: number; dayW?: number; avgW?: number; src: 'ficha' | 'va'; dc12?: boolean; dc24?: boolean; poeOnly?: boolean; text?: string };
  /** Soportes y cajas compatibles (de la web). [] = la cámara no tiene ninguno. */
  acc?: CameraAccessory[];
}

export type MountOn = 'poste' | 'esquina' | 'pared' | 'techo';
/** Accesorio de montaje compatible con una cámara: tipo, referencia, recomendado, montajes en que se usa y piezas con las que se monta. */
export interface CameraAccessory { t: 'caja' | MountOn | 'otros'; r: string; rec?: boolean; m: MountOn[]; w?: string[] }
