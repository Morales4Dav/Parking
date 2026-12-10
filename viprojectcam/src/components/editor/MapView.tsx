import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import maplibregl, { type GeoJSONSource, type ImageSource, type Map as MlMap, type StyleSpecification } from 'maplibre-gl';
import type { Floor, LatLng, Markup, NetNode, PlacedCamera, Project } from '../../types';
import { analyzeNetwork, networkGeo, radioOf, type NetworkReport } from '../../lib/network';
import { MEDIUM_COLOR, MEDIUM_LABEL, NET_KIND_LABEL, genericOf } from '../../data/network';
import { shapeGeo, shapeMeasure } from '../../lib/shapes';
import { useStore, type Tool } from '../../store/store';
import { buildScene, rulerLength, terrainOn, type CameraState } from '../../lib/scene';
import {
  angleDiff, bearingDeg, columnCenter, columnSide, dest, distM, fmtM, imagePxToLatLng, latLngToImagePx, makeColumn,
  metersPerPixelFromCalibration, overlayCorners, toPos,
} from '../../lib/geo';
import { productFor, refOf } from '../../data/catalog';
import { ensureTerrain, onTerrain, terrainVersion } from '../../lib/terrain';
import { FORM_NAME, cameraIconSvg } from '../CameraIcon';
import { focalForHfov, hfovAtFocal } from '../../lib/optics';
import { mapRef } from '../../lib/mapRef';
import { defaultCamera } from './placement';

/** Portapapeles de cámaras (Ctrl+C / Ctrl+V): vale entre proyectos de la misma pestaña. */
let camClipboard: { cam: Omit<PlacedCamera, 'id' | 'label'>; pasted: number } | null = null;
/** Portapapeles de equipos de red (switch, rack, caja, radio). El último que se copia (cámara o equipo) es el que se pega. */
let nodeClipboard: { node: Omit<NetNode, 'id' | 'label'>; pasted: number } | null = null;
/** Última posición del ratón sobre el mapa (null si está fuera). */
let mouseOnMap: LatLng | null = null;

/* ---------------- estilo base ---------------- */

const STYLE: StyleSpecification = {
  version: 8,
  sources: {
    // Abierto como fichero local (file://) no se envía Referer y OSM rechaza las teselas: se usa el callejero de Esri.
    osm: typeof location !== 'undefined' && location.protocol === 'file:'
      ? {
          type: 'raster',
          tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}'],
          tileSize: 256,
          maxzoom: 19,
          attribution: 'Callejero © Esri, HERE, Garmin, © OpenStreetMap',
        }
      : {
          type: 'raster',
          tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
          tileSize: 256,
          maxzoom: 19,
          attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        },
    esri: {
      type: 'raster',
      tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
      tileSize: 256,
      maxzoom: 19,
      attribution: 'Imágenes © Esri, Maxar, Earthstar Geographics y la comunidad de usuarios GIS',
    },
  },
  layers: [
    { id: 'bg', type: 'background', paint: { 'background-color': '#eef2f6' } },
    { id: 'osm', type: 'raster', source: 'osm', layout: { visibility: 'none' } },
    { id: 'esri', type: 'raster', source: 'esri', layout: { visibility: 'none' } },
  ],
};

const EMPTY = { type: 'FeatureCollection', features: [] } as GeoJSON.FeatureCollection;
const SOURCES = ['ptzRing', 'chFill', 'chEdge', 'bands', 'analytics', 'blind', 'shadows', 'outlines', 'clipped', 'analyticsEdge', 'ir', 'walls', 'rulers', 'rulerEnds', 'targets', 'draft', 'shapes', 'netLinks', 'netBeams'] as const;
export const SCENE_SOURCES = ['ptzRing', 'chFill', 'chEdge', 'bands', 'analytics', 'blind', 'shadows', 'outlines', 'clipped', 'analyticsEdge', 'ir', 'walls', 'rulers', 'rulerEnds', 'targets'] as const;

function hatch(color: string, bg: string | null, size = 8, lw = 2) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  if (bg) { g.fillStyle = bg; g.fillRect(0, 0, size, size); }
  g.strokeStyle = color;
  g.lineWidth = lw;
  g.beginPath();
  g.moveTo(0, size); g.lineTo(size, 0);
  g.moveTo(-size / 2, size / 2); g.lineTo(size / 2, -size / 2);
  g.moveTo(size / 2, size * 1.5); g.lineTo(size * 1.5, size / 2);
  g.stroke();
  return { width: size, height: size, data: new Uint8Array(g.getImageData(0, 0, size, size).data.buffer) };
}

function addVectorLayers(map: MlMap) {
  map.addImage('hatch-dark', hatch('rgba(15,23,42,0.85)', 'rgba(15,23,42,0.35)'));
  map.addImage('hatch-gray', hatch('rgba(71,85,105,0.9)', 'rgba(148,163,184,0.35)', 6, 1.5));
  for (const s of SOURCES) map.addSource(s, { type: 'geojson', data: EMPTY });
  map.addLayer({ id: 'ptzRing', type: 'fill', source: 'ptzRing', paint: { 'fill-color': '#0f766e', 'fill-opacity': ['*', 0.08, ['get', 'opacity']] } });
  map.addLayer({ id: 'ptzRingEdge', type: 'line', source: 'ptzRing', paint: { 'line-color': '#0f766e', 'line-width': 1.5, 'line-dasharray': [4, 3], 'line-opacity': ['get', 'opacity'] } });
  map.addLayer({ id: 'chFill', type: 'fill', source: 'chFill', paint: { 'fill-color': '#0f766e', 'fill-opacity': ['*', 0.1, ['get', 'opacity']] } });
  map.addLayer({ id: 'bands', type: 'fill', source: 'bands', paint: { 'fill-color': ['get', 'color'], 'fill-opacity': ['get', 'opacity'] } });
  map.addLayer({ id: 'analytics', type: 'fill', source: 'analytics', paint: { 'fill-color': '#7c3aed', 'fill-opacity': ['get', 'opacity'] } });
  map.addLayer({ id: 'blind', type: 'fill', source: 'blind', paint: { 'fill-pattern': 'hatch-gray', 'fill-opacity': ['get', 'opacity'] } });
  map.addLayer({ id: 'shadows', type: 'fill', source: 'shadows', paint: { 'fill-pattern': 'hatch-dark', 'fill-opacity': ['get', 'opacity'] } });
  map.addLayer({
    id: 'outlines', type: 'line', source: 'outlines',
    paint: {
      'line-color': ['case', ['boolean', ['get', 'sub'], false], '#0f766e', '#0b1633'],
      'line-width': ['case', ['get', 'selected'], 2, 1],
      'line-opacity': ['*', 0.7, ['get', 'opacity']],
    },
  });
  map.addLayer({ id: 'chEdge', type: 'line', source: 'chEdge', paint: { 'line-color': '#0f766e', 'line-width': 2.5, 'line-dasharray': [3, 2], 'line-opacity': ['get', 'opacity'] } });
  map.addLayer({ id: 'clipped', type: 'line', source: 'clipped', paint: { 'line-color': '#475569', 'line-width': 1.5, 'line-dasharray': [3, 3], 'line-opacity': ['get', 'opacity'] } });
  map.addLayer({ id: 'analyticsEdge', type: 'line', source: 'analyticsEdge', paint: { 'line-color': '#6d28d9', 'line-width': 3, 'line-opacity': ['get', 'opacity'] } });
  map.addLayer({ id: 'ir', type: 'line', source: 'ir', paint: { 'line-color': '#dc2626', 'line-width': 2, 'line-dasharray': [2, 2], 'line-opacity': ['get', 'opacity'] } });
  map.addLayer({ id: 'targets', type: 'line', source: 'targets', paint: { 'line-color': ['case', ['get', 'obstructed'], '#dc2626', '#1d4ed8'], 'line-width': 2, 'line-dasharray': [2, 1.5] } });
  map.addLayer({
    id: 'walls-casing', type: 'line', source: 'walls', layout: { 'line-cap': 'round', 'line-join': 'round' },
    // Borde blanco por debajo para que el muro destaque sobre el satélite y los haces
    paint: { 'line-color': '#ffffff', 'line-width': ['match', ['get', 'kind'], 'valla', 7, 'columna', 5, 11], 'line-opacity': 0.95 },
  });
  map.addLayer({
    id: 'columns-dot', type: 'circle', source: 'walls', filter: ['==', ['geometry-type'], 'Point'],
    paint: { 'circle-radius': 5, 'circle-color': ['case', ['get', 'selected'], '#ca181a', '#111111'], 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2 },
  });
  map.addLayer({
    id: 'columns', type: 'fill', source: 'walls', filter: ['==', ['geometry-type'], 'Polygon'],
    paint: { 'fill-color': ['case', ['get', 'selected'], '#ca181a', '#111111'] },
  });
  map.addLayer({
    id: 'walls', type: 'line', source: 'walls', layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': ['case', ['get', 'selected'], '#ca181a', ['==', ['get', 'kind'], 'valla'], '#334155', '#111111'],
      'line-width': ['match', ['get', 'kind'], 'valla', 4, 'columna', 2, 7],
    },
  });
  map.addLayer({ id: 'walls-hit', type: 'line', source: 'walls', paint: { 'line-color': '#000', 'line-opacity': 0, 'line-width': 16 } });
  map.addLayer({ id: 'rulers', type: 'line', source: 'rulers', paint: { 'line-color': ['case', ['get', 'selected'], '#1d4ed8', '#0b1633'], 'line-width': 2, 'line-dasharray': [3, 2] } });
  map.addLayer({ id: 'rulers-hit', type: 'line', source: 'rulers', paint: { 'line-color': '#000', 'line-opacity': 0, 'line-width': 12 } });
  map.addLayer({ id: 'rulerEnds', type: 'circle', source: 'rulerEnds', paint: { 'circle-radius': 4, 'circle-color': '#fff', 'circle-stroke-color': '#0b1633', 'circle-stroke-width': 2 } });
  // Dibujo libre (línea, polígono, rectángulo, círculo)
  map.addLayer({ id: 'shapes-fill', type: 'fill', source: 'shapes', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.15 } });
  map.addLayer({ id: 'shapes-line', type: 'line', source: 'shapes', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': ['case', ['get', 'selected'], 4, 2.5] } });
  map.addLayer({ id: 'shapes-hit', type: 'line', source: 'shapes', paint: { 'line-color': '#000', 'line-opacity': 0, 'line-width': 14 } });
  // Red: haces de las radios y tramos (cable continuo, radio discontinuo; en rojo si tienen un error)
  map.addLayer({ id: 'netBeams', type: 'fill', source: 'netBeams', paint: { 'fill-color': '#7c3aed', 'fill-opacity': ['case', ['get', 'selected'], 0.16, 0.07] } });
  map.addLayer({ id: 'netBeams-edge', type: 'line', source: 'netBeams', paint: { 'line-color': '#7c3aed', 'line-width': 1, 'line-dasharray': [3, 2], 'line-opacity': 0.6 } });
  const netColor: maplibregl.ExpressionSpecification = ['case', ['get', 'bad'], '#dc2626', ['match', ['get', 'medium'], 'fibra', MEDIUM_COLOR.fibra, 'radio', MEDIUM_COLOR.radio, MEDIUM_COLOR.utp]];
  map.addLayer({ id: 'netLinks-casing', type: 'line', source: 'netLinks', layout: { 'line-cap': 'round' }, paint: { 'line-color': '#fff', 'line-width': ['case', ['get', 'selected'], 8, 6], 'line-opacity': 0.9 } });
  map.addLayer({ id: 'netLinks', type: 'line', source: 'netLinks', filter: ['!=', ['get', 'medium'], 'radio'], layout: { 'line-cap': 'round' }, paint: { 'line-color': netColor, 'line-width': ['case', ['get', 'selected'], 4.5, 3] } });
  map.addLayer({ id: 'netLinks-radio', type: 'line', source: 'netLinks', filter: ['==', ['get', 'medium'], 'radio'], paint: { 'line-color': netColor, 'line-width': ['case', ['get', 'selected'], 4.5, 3], 'line-dasharray': [2, 1.2] } });
  map.addLayer({ id: 'netLinks-hit', type: 'line', source: 'netLinks', paint: { 'line-color': '#000', 'line-opacity': 0, 'line-width': 14 } });
  map.addLayer({ id: 'draft-fill', type: 'fill', source: 'draft', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': '#1d4ed8', 'fill-opacity': 0.1 } });
  map.addLayer({ id: 'draft', type: 'line', source: 'draft', paint: { 'line-color': '#1d4ed8', 'line-width': 3, 'line-dasharray': [2, 1] } });
}

/* ---------------- marcadores sincronizados ---------------- */

interface MarkerSpec {
  key: string;
  at: LatLng;
  html: string;
  draggable?: boolean;
  anchor?: maplibregl.PositionAnchor;
  onDrag?: (p: LatLng) => void;
  onDragEnd?: (p: LatLng) => void;
  onClick?: () => void;
  onDblClick?: () => void;
  /** No recoge clics (deja pasar el clic y el doble clic al mapa). */
  inert?: boolean;
}

function useMarkers(map: MlMap | null, specs: MarkerSpec[]) {
  const reg = useRef(new Map<string, { m: maplibregl.Marker; html: string; drag: boolean }>());
  const latest = useRef(new Map<string, MarkerSpec>());
  useEffect(() => {
    if (!map) return;
    const next = new Map(specs.map((s) => [s.key, s]));
    latest.current = next;
    for (const [k, v] of reg.current) {
      if (!next.has(k)) { v.m.remove(); reg.current.delete(k); }
    }
    for (const s of specs) {
      let r = reg.current.get(s.key);
      if (!r) {
        const el = document.createElement('div');
        el.className = 'mk';
        el.innerHTML = s.html;
        if (s.inert) el.style.pointerEvents = 'none';
        const m = new maplibregl.Marker({ element: el, draggable: !!s.draggable, anchor: s.anchor ?? 'center' }).setLngLat(toPos(s.at) as [number, number]).addTo(map);
        const key = s.key;
        m.on('drag', () => { const ll = m.getLngLat(); latest.current.get(key)?.onDrag?.({ lat: ll.lat, lng: ll.lng }); });
        m.on('dragend', () => { const ll = m.getLngLat(); latest.current.get(key)?.onDragEnd?.({ lat: ll.lat, lng: ll.lng }); });
        el.addEventListener('click', (e) => { e.stopPropagation(); latest.current.get(key)?.onClick?.(); });
        el.addEventListener('dblclick', (e) => { e.stopPropagation(); e.preventDefault(); latest.current.get(key)?.onDblClick?.(); });
        r = { m, html: s.html, drag: !!s.draggable };
        reg.current.set(s.key, r);
      } else {
        if (!(r.m as unknown as { _isDragging?: boolean })._isDragging) r.m.setLngLat(toPos(s.at) as [number, number]);
        if (r.html !== s.html) { r.m.getElement().innerHTML = s.html; r.html = s.html; }
        if (r.drag !== !!s.draggable) { r.m.setDraggable(!!s.draggable); r.drag = !!s.draggable; }
      }
    }
  });
  useEffect(() => () => { for (const v of reg.current.values()) v.m.remove(); reg.current.clear(); }, [map]);
}

/* ---------------- componente ---------------- */

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const PERSON_SVG = `<svg width="16" height="16" viewBox="0 0 24 24" fill="#0b1633"><circle cx="12" cy="6" r="4"/><path d="M4 22c0-5 3.6-8 8-8s8 3 8 8z"/></svg>`;

export default function MapView({ project, floor, readOnly }: { project: Project; floor: Floor; readOnly: boolean }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MlMap | null>(null);
  const tool = useStore((s) => s.tool);
  const selection = useStore((s) => s.selection);
  const layers = useStore((s) => s.layers);
  const st = useStore.getState();
  // El borrador va ligado a la herramienta con la que se empezó: al cambiar de herramienta se empieza de cero
  const [draftState, setDraftState] = useState<{ tool: Tool; pts: LatLng[] }>({ tool: 'select', pts: [] });
  const draft = draftState.tool === tool ? draftState.pts : NO_PTS;
  const setDraft = useCallback((pts: LatLng[]) => setDraftState({ tool: useStore.getState().tool, pts }), []);
  /** Herramienta Enlace: primer extremo elegido (cámara o nodo). */
  const [linkStart, setLinkStart] = useState<string | null>(null);
  const [calib, setCalib] = useState<{ overlayId: string; pts: LatLng[]; meters: string } | null>(null);
  const [centerInfo, setCenterInfo] = useState<LatLng>({ lat: project.center?.lat ?? 40.4, lng: project.center?.lng ?? -3.7 });

  // Estado vivo para los manejadores del mapa
  const live = useRef({ tool, floor, selection, readOnly, project, draft, calib, linkStart });
  const snapRef = useRef<(p: LatLng, exceptWall?: string) => LatLng>((p) => p);
  live.current = { tool, floor, selection, readOnly, project, draft, calib, linkStart };

  /** Enlace: elige un extremo; con el segundo, crea el tramo. */
  const pickEndpoint = (id: string) => {
    const s = useStore.getState();
    const f = live.current.floor;
    const start = live.current.linkStart;
    if (!start || start === id) {
      setLinkStart(id);
      const ep = f.nodes?.find((n) => n.id === id)?.position ?? f.devices.find((d) => d.id === id)?.position;
      setDraft(ep ? [ep] : []);
      return;
    }
    const medium = s.linkMedium;
    const isCam = (x: string) => f.devices.some((d) => d.id === x);
    const node = (x: string) => f.nodes?.find((n) => n.id === x);
    if (isCam(start) && isCam(id)) return s.showToast('Dos cámaras no se unen entre sí: une cada una a un switch, una caja o el rack');
    if (medium === 'radio' && (node(start)?.kind !== 'radio' || node(id)?.kind !== 'radio'))
      return s.showToast('Un radioenlace une dos equipos Radioenlace: colócalos primero en cada extremo (menú Red)');
    if ((f.links ?? []).some((l) => (l.a === start && l.b === id) || (l.a === id && l.b === start))) return s.showToast('Esos dos puntos ya están unidos');
    const prev = [...(f.links ?? [])].reverse().find((l) => l.medium === medium);
    const lid = s.addLink({ a: start, b: id, medium, productId: medium === 'radio' ? undefined : prev?.productId ?? genericOf(medium) });
    s.select({ kind: 'link', id: lid });
    setLinkStart(null);
    setDraft([]);
  };
  linkPick = pickEndpoint;

  /* --- crear mapa --- */
  useEffect(() => {
    const c = project.center ?? { lat: 40.4168, lng: -3.7038, zoom: 17 };
    const m = new maplibregl.Map({
      container: containerRef.current!,
      style: STYLE,
      center: [c.lng, c.lat],
      zoom: c.zoom,
      maxZoom: 22,
      preserveDrawingBuffer: true,
      attributionControl: { compact: false },
    } as maplibregl.MapOptions);
    m.dragRotate.disable();
    m.touchZoomRotate.disableRotation();
    m.addControl(new maplibregl.NavigationControl({ showCompass: true, visualizePitch: false }), 'top-right');
    m.addControl(new maplibregl.ScaleControl({ unit: 'metric', maxWidth: 140 }), 'bottom-right');
    m.on('load', () => {
      addVectorLayers(m);
      setMap(m);
    });
    let t: ReturnType<typeof setTimeout>;
    m.on('moveend', () => {
      const ce = m.getCenter();
      setCenterInfo({ lat: ce.lat, lng: ce.lng });
      clearTimeout(t);
      t = setTimeout(() => {
        if (live.current.readOnly) return;
        useStore.getState().updateProject(live.current.project.id, { center: { lat: ce.lat, lng: ce.lng, zoom: m.getZoom() } });
      }, 800);
    });
    mapRef.current = m;
    return () => {
      mapRef.current = null;
      m.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id]);

  /* --- capa base --- */
  useEffect(() => {
    if (!map) return;
    const bl = project.baseLayer;
    map.setLayoutProperty('osm', 'visibility', bl === 'mapa' ? 'visible' : 'none');
    map.setLayoutProperty('esri', 'visibility', bl === 'satelite' ? 'visible' : 'none');
    map.setPaintProperty('bg', 'background-color', bl === 'blanco' ? '#ffffff' : '#eef2f6');
  }, [map, project.baseLayer]);

  /* --- escena --- */
  const selectedId = selection?.id ?? null;
  const selectedCh = selection?.kind === 'camera' ? selection.ch ?? null : null;
  // Relieve: se descargan las teselas alrededor de cada cámara y se recalcula al llegar
  const [terrainV, setTerrainV] = useState(terrainVersion());
  useEffect(() => onTerrain(() => setTerrainV(terrainVersion())), []);
  useEffect(() => {
    if (!terrainOn(project)) return;
    for (const d of floor.devices) {
      const p = productFor(d);
      const reach = p ? Math.max(p.thermal?.johnson.det[0] ?? 0, p.dori?.atMax?.D ?? p.dori?.atMin.D ?? 0, 150) : 150;
      ensureTerrain(d.position, Math.min(reach * 1.3, 3000));
    }
    for (const n of floor.nodes ?? []) {
      const r = radioOf(n);
      if (r) ensureTerrain(n.position, Math.min(r.practicalM, 6000));
    }
  }, [floor.devices, floor.nodes, project.base, project.terrain, project.baseLayer]);
  const scene = useMemo(
    () => buildScene(floor, { dori: layers.dori, ir: layers.ir, ciega: layers.ciega, sombras: layers.sombras, analitica: layers.analitica, selectedId, selectedCh, project }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [floor, layers, selectedId, selectedCh, project.analytics, project.terrain, project.base, project.baseLayer, terrainV],
  );
  useEffect(() => {
    if (!map) return;
    const apply = () => {
      for (const k of SCENE_SOURCES) {
        (map.getSource(k) as GeoJSONSource).setData(scene[k]);
      }
    };
    apply();
    mapRef.refresh = apply;
  }, [map, scene]);

  /* --- red de comunicaciones y dibujo libre --- */
  const net = useMemo(() => analyzeNetwork(project, floor), [project, floor, terrainV]);
  const showNet = layers.red !== false;
  useEffect(() => {
    if (!map) return;
    const g = networkGeo(project, floor, net, selectedId);
    (map.getSource('netLinks') as GeoJSONSource).setData(showNet ? g.netLinks : EMPTY);
    (map.getSource('netBeams') as GeoJSONSource).setData(showNet ? g.netBeams : EMPTY);
    (map.getSource('shapes') as GeoJSONSource).setData(shapeGeo(floor.markups, selectedId));
  }, [map, net, floor, selectedId, showNet, project]);

  /* --- planos (capas de imagen) --- */
  useEffect(() => {
    if (!map) return;
    const ids = new Set(floor.overlays.map((o) => `ov-${o.id}`));
    for (const l of map.getStyle().layers) {
      if (l.id.startsWith('ov-') && !ids.has(l.id)) { map.removeLayer(l.id); map.removeSource(l.id); }
    }
    for (const o of floor.overlays) {
      const id = `ov-${o.id}`;
      const coords = overlayCorners(o).map((p) => [p.lng, p.lat]) as [[number, number], [number, number], [number, number], [number, number]];
      const src = map.getSource(id) as ImageSource | undefined;
      if (!src) {
        map.addSource(id, { type: 'image', url: o.imageUrl, coordinates: coords });
        map.addLayer({ id, type: 'raster', source: id, paint: { 'raster-opacity': o.opacity, 'raster-fade-duration': 0 } }, 'bands');
      } else {
        // Recortado: imagen nueva
        if ((src as ImageSource & { url?: string }).url !== o.imageUrl) src.updateImage({ url: o.imageUrl, coordinates: coords });
        else src.setCoordinates(coords);
        map.setPaintProperty(id, 'raster-opacity', o.opacity);
      }
    }
    // Orden: el último de la lista queda encima
    for (const o of floor.overlays) if (map.getLayer(`ov-${o.id}`)) map.moveLayer(`ov-${o.id}`, 'bands');
  }, [map, floor.overlays]);

  /* --- borrador de herramientas --- */
  useEffect(() => {
    if (!map) return;
    if (draft.length === 0) (map.getSource('draft') as GeoJSONSource).setData(EMPTY);
  }, [map, draft]);
  useEffect(() => {
    setDraft([]);
    setLinkStart(null);
    if (tool !== 'calibrar') setCalib(null);
  }, [tool]);

  /* --- eventos del mapa --- */
  useEffect(() => {
    if (!map) return;
    /** Imán: si hay un extremo de muro a menos de 12 px, se une a él. */
    const snap = (p: LatLng, exceptWall?: string): LatLng => {
      const pp = map.project([p.lng, p.lat]);
      let best: LatLng | null = null;
      let bestD = 12;
      for (const w of live.current.floor.walls) {
        if (w.id === exceptWall || w.kind === 'columna') continue;
        for (const q of [w.a, w.b]) {
          const qp = map.project([q.lng, q.lat]);
          const d = Math.hypot(qp.x - pp.x, qp.y - pp.y);
          if (d < bestD) { bestD = d; best = q; }
        }
      }
      return best ?? p;
    };
    snapRef.current = snap;

    // Girar la cámara seleccionada arrastrando su haz
    let rotating: string | null = null;
    let rotatingCh: number | null = null;
    const camUnder = (e: maplibregl.MapMouseEvent) => {
      const { tool: t, selection: sel, readOnly: ro, floor: f } = live.current;
      if (t !== 'select' || ro || sel?.kind !== 'camera') return null;
      const cam = f.devices.find((d) => d.id === sel.id);
      if (!cam || cam.locked || cam.parentId) return null;
      const hits = map.queryRenderedFeatures(e.point, { layers: ['bands', 'analytics', 'blind', 'outlines', 'chFill', 'chEdge'] }).filter((x) => x.properties?.cam === cam.id);
      if (!hits.length) return null;
      // Canal extra con orientación propia (tándem, domo doble): se gira ese canal
      const want = sel.ch ?? null;
      const pick = hits.find((x) => (x.properties?.ch ?? null) === want) ?? hits.find((x) => x.properties?.ch == null) ?? hits[0];
      const ch = (pick.properties?.ch ?? null) as number | null;
      const linked = ch == null || productFor(cam)?.channels?.[ch]?.linked !== false;
      return { cam, ch: linked ? null : ch };
    };
    const onDown = (e: maplibregl.MapMouseEvent) => {
      const hit = camUnder(e);
      if (!hit) return;
      const { cam } = hit;
      e.preventDefault();
      rotatingCh = hit.ch;
      rotating = cam.id;
      map.dragPan.disable();
      map.getCanvas().style.cursor = 'grabbing';
    };
    const onUp = () => {
      if (!rotating) return;
      rotating = null;
      map.dragPan.enable();
      map.getCanvas().style.cursor = '';
    };
    const onMove = (e: maplibregl.MapMouseEvent) => {
      mouseOnMap = { lat: e.lngLat.lat, lng: e.lngLat.lng };
      if (rotating) {
        const cam = live.current.floor.devices.find((d) => d.id === rotating);
        if (!cam) return;
        const b = Math.round(bearingDeg(cam.position, { lat: e.lngLat.lat, lng: e.lngLat.lng }));
        if (rotatingCh != null) {
          const chs = [...(cam.channels ?? [])];
          chs[rotatingCh] = { ...chs[rotatingCh], bearingDeg: b };
          useStore.getState().updateCamera(cam.id, { channels: chs });
        } else useStore.getState().updateCamera(cam.id, { bearingDeg: b, targetBearingDeg: undefined });
        return;
      }
      if (live.current.tool === 'select') map.getCanvas().style.cursor = camUnder(e) ? 'grab' : '';
      const { draft: d, tool: t, calib: cal } = live.current;
      const pts = t === 'calibrar' ? cal?.pts ?? [] : d;
      const here = { lat: e.lngLat.lat, lng: e.lngLat.lng };
      if (pts.length >= 1 && SHAPE_TOOLS.includes(t)) {
        const prev = shapeGeo([{ id: 'draft', kind: t as Markup['kind'], points: [...pts, here] }], null);
        (map.getSource('draft') as GeoJSONSource).setData(prev);
        return;
      }
      if (pts.length === 1 && ['muro', 'regla', 'calibrar', 'enlace'].includes(t)) {
        const end = t === 'muro' ? snap({ lat: e.lngLat.lat, lng: e.lngLat.lng }) : { lat: e.lngLat.lat, lng: e.lngLat.lng };
        (map.getSource('draft') as GeoJSONSource).setData({
          type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [toPos(pts[0]), toPos(end)] },
        });
      }
    };
    const onClick = (e: maplibregl.MapMouseEvent) => {
      const target = e.originalEvent.target as HTMLElement;
      if (target.closest('.mk')) return;
      const s = useStore.getState();
      const { tool: t, floor: f, selection: sel, readOnly: ro } = live.current;
      const p = { lat: e.lngLat.lat, lng: e.lngLat.lng };

      if (t === 'select' || ro) {
        const box: [[number, number], [number, number]] = [[e.point.x - 4, e.point.y - 4], [e.point.x + 4, e.point.y + 4]];
        const w = map.queryRenderedFeatures(box, { layers: ['walls-hit', 'columns', 'columns-dot'] })[0];
        if (w) return s.select({ kind: 'wall', id: w.properties!.id as string });
        const r = map.queryRenderedFeatures(box, { layers: ['rulers-hit', 'shapes-hit'] })[0];
        if (r) return s.select({ kind: 'markup', id: r.properties!.id as string });
        const nl = map.queryRenderedFeatures(box, { layers: ['netLinks-hit'] })[0];
        if (nl) return s.select({ kind: 'link', id: nl.properties!.id as string });
        const sf = map.queryRenderedFeatures(e.point, { layers: ['shapes-fill'] })[0];
        const hitsC = map.queryRenderedFeatures(e.point, { layers: ['bands', 'analytics', 'outlines', 'chFill'] });
        // Una figura rellena solo se elige si no hay una cámara debajo
        if (sf && !hitsC.length) return s.select({ kind: 'markup', id: sf.properties!.id as string });
        // Si hay varias lentes bajo el clic, se prefiere la principal salvo que ya estuviera seleccionada
        const cur = s.selection?.kind === 'camera' ? s.selection : null;
        const b = hitsC.find((x) => cur && x.properties?.cam === cur.id && (x.properties?.ch ?? null) !== (cur.ch ?? null)) ?? hitsC[0];
        if (b) {
          const id = b.properties!.cam as string;
          const d = f.devices.find((x) => x.id === id);
          if (d?.parentId && s.selection?.id !== d.parentId) return s.select({ kind: 'camera', id: d.parentId });
          const ch = b.properties?.ch as number | undefined;
          const own = ch != null && productFor(d ?? { productId: '' })?.channels?.[ch]?.linked === false;
          return s.select({ kind: 'camera', id, ...(own ? { ch } : {}) });
        }
        return s.select(null);
      }
      if (t === 'muro') {
        // Muros encadenados: cada clic añade un tramo unido al anterior; doble clic, Esc o cerrar en un extremo termina.
        const q = snap(p);
        const d = live.current.draft;
        if (d.length === 0) return setDraft([q]);
        if (distM(d[0], q) < 0.2) return setDraft([]);
        const prev = [...live.current.floor.walls].reverse().find((w) => w.kind !== 'columna');
        const id = s.addWall({ a: d[0], b: q, heightM: prev?.heightM ?? 3, kind: prev?.kind ?? 'muro' });
        s.select({ kind: 'wall', id });
        const closed = q !== p; // se ha unido a un muro existente: termina la cadena
        setDraft(closed ? [] : [q]);
        return;
      }
      if (t === 'columna') {
        // Columna: un clic la coloca (cuadrada, del mismo tamaño y altura que la última)
        const last = [...live.current.floor.walls].reverse().find((w) => w.kind === 'columna');
        const id = s.addWall({ ...makeColumn(p, last ? columnSide(last) : 0.4), heightM: last?.heightM ?? 3, kind: 'columna' });
        s.select({ kind: 'wall', id });
        return;
      }
      if (t === 'regla') {
        const d = live.current.draft;
        if (d.length === 0) return setDraft([p]);
        if (distM(d[0], p) < 0.2) return;
        const id = s.addMarkup({ kind: 'regla', points: [d[0], p] });
        s.select({ kind: 'markup', id });
        setDraft([]);
        return;
      }
      if (SHAPE_TOOLS.includes(t)) {
        const d = live.current.draft;
        const two = t === 'rectangulo' || t === 'circulo';
        // El doble clic manda antes dos clics: no se repite un vértice en el mismo sitio
        if (d.length && map.project([d[d.length - 1].lng, d[d.length - 1].lat]).dist(e.point) < 4) return;
        const pts = [...d, p];
        if (two && pts.length === 2) {
          const id = s.addMarkup({ kind: t as Markup['kind'], points: pts, color: s.drawColor });
          s.select({ kind: 'markup', id });
          setDraft([]);
          return;
        }
        // Polígono: clic sobre el primer vértice lo cierra
        if (t === 'poligono' && d.length >= 3 && map.project([d[0].lng, d[0].lat]).dist(e.point) < 10) {
          const id = s.addMarkup({ kind: 'poligono', points: d, color: s.drawColor });
          s.select({ kind: 'markup', id });
          setDraft([]);
          return;
        }
        setDraft(pts);
        return;
      }
      if (t === 'nodo') {
        const id = s.addNode({ kind: s.netKind, position: p });
        s.select({ kind: 'node', id });
        return;
      }
      if (t === 'enlace') {
        // Clic cerca de una cámara o un equipo (a menos de 24 px): ese es el extremo
        let best: string | null = null;
        let bd = 24;
        for (const x of [...f.devices.filter((d) => !d.parentId), ...(f.nodes ?? [])]) {
          const dd = map.project([x.position.lng, x.position.lat]).dist(e.point);
          if (dd < bd) { bd = dd; best = x.id; }
        }
        if (best) linkPick?.(best);
        else s.showToast('Haz clic sobre una cámara o un equipo de red');
        return;
      }
      if (t === 'texto') {
        const text = prompt('Texto de la anotación');
        if (text?.trim()) s.addMarkup({ kind: 'texto', points: [p], text: text.trim() });
        s.setTool('select');
        return;
      }
      if (t === 'muneco') {
        const cam = sel?.kind === 'camera' ? f.devices.find((d) => d.id === sel.id) : undefined;
        if (!cam) return s.showToast('Selecciona primero una cámara para colocar su muñeco');
        s.updateCamera(cam.id, { targetDistanceM: distM(cam.position, p), targetBearingDeg: bearingDeg(cam.position, p) });
        return;
      }
      if (t === 'calibrar') {
        const cal = live.current.calib;
        if (!cal) return;
        if (cal.pts.length < 2) setCalib({ ...cal, pts: [...cal.pts, p] });
      }
    };
    const onDbl = (e: maplibregl.MapMouseEvent) => {
      const t = live.current.tool;
      if (t === 'muro') { e.preventDefault(); setDraft([]); }
      if (t === 'linea' || t === 'poligono') {
        e.preventDefault();
        const d = live.current.draft;
        const s = useStore.getState();
        if (d.length >= (t === 'linea' ? 2 : 3)) {
          const id = s.addMarkup({ kind: t, points: d, color: s.drawColor });
          s.select({ kind: 'markup', id });
        }
        setDraft([]);
      }
    };
    map.on('mousedown', onDown);
    window.addEventListener('mouseup', onUp);
    map.on('mousemove', onMove);
    const onOut = () => { mouseOnMap = null; };
    map.on('mouseout', onOut);
    map.on('click', onClick);
    map.on('dblclick', onDbl);
    return () => {
      map.off('mousedown', onDown);
      window.removeEventListener('mouseup', onUp);
      map.off('mousemove', onMove);
      map.off('mouseout', onOut);
      map.off('click', onClick);
      map.off('dblclick', onDbl);
    };
  }, [map]);

  /* --- cursor --- */
  useEffect(() => {
    if (map) map.getCanvas().style.cursor = tool === 'select' || readOnly ? '' : 'crosshair';
  }, [map, tool, readOnly]);

  /* --- iniciar calibración desde el panel --- */
  useEffect(() => {
    if (tool === 'calibrar' && selection?.kind === 'overlay') setCalib({ overlayId: selection.id, pts: [], meters: '' });
  }, [tool, selection]);

  /* --- teclado --- */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') return;
      const s = useStore.getState();
      if (e.key === 'Escape') { setDraft([]); setCalib(null); setLinkStart(null); s.setTool('select'); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd' && s.selection?.kind === 'camera' && !live.current.readOnly) {
        e.preventDefault();
        s.duplicateCamera(s.selection.id);
        return;
      }
      const pasteNode = (src: Omit<NetNode, 'id' | 'label'>, n: number) => {
        const at = mouseOnMap ?? dest(src.position, 5 * n, 90);
        const id = s.addNode({ ...JSON.parse(JSON.stringify(src)), position: at });
        s.select({ kind: 'node', id });
      };
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd' && s.selection?.kind === 'node' && !live.current.readOnly) {
        const n = live.current.floor.nodes?.find((x) => x.id === s.selection!.id);
        if (!n) return;
        e.preventDefault();
        const { id: _i, label: _l, ...rest } = n;
        const id = s.addNode({ ...JSON.parse(JSON.stringify(rest)), position: dest(n.position, 5, 90) });
        s.select({ kind: 'node', id });
        return;
      }
      // Copiar y pegar cámaras (Ctrl+C / Ctrl+V), como Duplicar pero donde quieras
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'c' && s.selection?.kind === 'camera' && !window.getSelection()?.toString()) {
        const cam = live.current.floor.devices.find((d) => d.id === s.selection!.id);
        if (!cam) return;
        const src = cam.parentId ? live.current.floor.devices.find((d) => d.id === cam.parentId) ?? cam : cam;
        const { id: _i, label: _l, locked: _k, parentId: _p, ...rest } = src;
        camClipboard = { cam: JSON.parse(JSON.stringify(rest)), pasted: 0 };
        nodeClipboard = null;
        e.preventDefault();
        s.showToast(`${src.label} copiada · Ctrl+V para pegarla`);
        return;
      }
      if (mod && e.key.toLowerCase() === 'c' && s.selection?.kind === 'node' && !window.getSelection()?.toString()) {
        const n = live.current.floor.nodes?.find((x) => x.id === s.selection!.id);
        if (!n) return;
        const { id: _i, label: _l, ...rest } = n;
        nodeClipboard = { node: JSON.parse(JSON.stringify(rest)), pasted: 0 };
        camClipboard = null;
        e.preventDefault();
        s.showToast(`${n.label} copiado · Ctrl+V para pegarlo`);
        return;
      }
      if (mod && e.key.toLowerCase() === 'v' && nodeClipboard && !live.current.readOnly) {
        e.preventDefault();
        nodeClipboard.pasted++;
        pasteNode(nodeClipboard.node, nodeClipboard.pasted);
        return;
      }
      if (mod && e.key.toLowerCase() === 'v' && camClipboard && !live.current.readOnly) {
        e.preventDefault();
        camClipboard.pasted++;
        const c = camClipboard.cam;
        const at = mouseOnMap ?? dest(c.position, 5 * camClipboard.pasted, c.bearingDeg + 90);
        const id = s.addCamera({ ...JSON.parse(JSON.stringify(c)), position: at });
        s.select({ kind: 'camera', id });
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && s.selection && !live.current.readOnly) {
        const { kind, id } = s.selection;
        if (kind === 'camera') s.removeCamera(id);
        if (kind === 'wall') s.removeWall(id);
        if (kind === 'markup') s.removeMarkup(id);
        if (kind === 'node') s.removeNode(id);
        if (kind === 'link') s.removeLink(id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  /* --- marcadores --- */
  const specs: MarkerSpec[] = [];
  const editable = !readOnly;
  for (const cs of scene.states) {
    if (cs.cam.parentId) continue;
    const chState = selectedId === cs.cam.id && selectedCh != null ? scene.channels.find((c) => c.cam.id === `${cs.cam.id}#${selectedCh + 2}`) : undefined;
    specs.push(...cameraMarkers(cs, selectedId === cs.cam.id, editable, tool, chState ? { st: chState, index: selectedCh! } : undefined, linkStart === cs.cam.id));
  }
  for (const m of floor.markups) {
    if (m.kind === 'regla' && m.points.length === 2) {
      const mid = { lat: (m.points[0].lat + m.points[1].lat) / 2, lng: (m.points[0].lng + m.points[1].lng) / 2 };
      specs.push({ key: `rl:${m.id}`, at: mid, html: `<div class="map-tag light">${fmtM(rulerLength(m.points), 2)}</div>`, onClick: () => st.select({ kind: 'markup', id: m.id }) });
      if (selectedId === m.id && editable) {
        m.points.forEach((pt, i) =>
          specs.push({
            key: `rl:${m.id}:${i}`, at: pt, html: '<div class="handle square"></div>', draggable: true,
            onDrag: (p) => st.updateFloor((f) => ({ markups: f.markups.map((x) => (x.id === m.id ? { ...x, points: x.points.map((q, j) => (j === i ? p : q)) } : x)) })),
          }),
        );
      }
    }
    if (m.kind === 'texto') {
      specs.push({
        key: `tx:${m.id}`, at: m.points[0], html: `<div class="map-text">${esc(m.text ?? '')}</div>`, draggable: editable,
        onClick: () => st.select({ kind: 'markup', id: m.id }),
        onDragEnd: (p) => st.updateFloor((f) => ({ markups: f.markups.map((x) => (x.id === m.id ? { ...x, points: [p] } : x)) })),
      });
    }
  }
  if (selection?.kind === 'wall' && editable) {
    const w = floor.walls.find((x) => x.id === selection.id);
    if (w?.kind === 'columna') {
      // Columna: solo se mueve entera (el tamaño se cambia en el panel)
      specs.push({
        key: `w:${w.id}:col`, at: columnCenter(w), draggable: true,
        html: `<div class="map-tag" style="cursor:move;transform:translate(14px,-14px)" title="Arrastra para mover la columna">✥ Columna ${String(Math.round(columnSide(w) * 100))} cm · ${w.heightM} m</div>`,
        onDrag: (p) => st.updateWall(w.id, makeColumn(p, columnSide(w))),
      });
    } else if (w) {
      const moveEnd = (end: 'a' | 'b', p: LatLng) => {
        const cur = live.current.floor.walls.find((x) => x.id === w.id);
        if (!cur) return;
        const old = cur[end];
        // los muros unidos en ese punto se mueven juntos
        st.updateFloor((f) => ({
          walls: f.walls.map((x) => {
            if (x.id === w.id) return { ...x, [end]: p };
            const na = distM(x.a, old) < 0.01 ? p : x.a;
            const nb = distM(x.b, old) < 0.01 ? p : x.b;
            return na === x.a && nb === x.b ? x : { ...x, a: na, b: nb };
          }),
        }));
      };
      for (const end of ['a', 'b'] as const) {
        specs.push({
          key: `w:${w.id}:${end}`, at: w[end], html: '<div class="handle square"></div>', draggable: true,
          onDrag: (p) => moveEnd(end, p),
          onDragEnd: (p) => { const q = snapRef.current(p, w.id); if (q !== p) moveEnd(end, q); },
          // Doble clic: separa esta esquina de los muros unidos (se retira 30 cm hacia dentro del muro)
          onDblClick: () => {
            const f = live.current.floor;
            const cur = f.walls.find((x) => x.id === w.id);
            if (!cur) return;
            const joined = f.walls.some((x) => x.id !== w.id && (distM(x.a, cur[end]) < 0.01 || distM(x.b, cur[end]) < 0.01));
            if (!joined) return st.showToast('Esta esquina no está unida a otro muro');
            const other = end === 'a' ? cur.b : cur.a;
            const len = distM(cur[end], other);
            const t = Math.min(0.3, len / 4) / len;
            const p = { lat: cur[end].lat + (other.lat - cur[end].lat) * t, lng: cur[end].lng + (other.lng - cur[end].lng) * t };
            st.updateWall(w.id, { [end]: p });
            st.showToast('Esquina separada: ahora este muro se mueve solo');
          },
        });
      }
      const mid = { lat: (w.a.lat + w.b.lat) / 2, lng: (w.a.lng + w.b.lng) / 2 };
      // Tirador central: mueve el muro entero y lo separa de los muros a los que estuviera unido
      specs.push({
        key: `w:${w.id}:tag`, at: mid, draggable: true,
        html: `<div class="map-tag" style="cursor:move" title="Arrastra para mover el muro (se separa de los demás)">✥ ${w.kind === 'muro' ? 'Muro' : w.kind === 'valla' ? 'Valla' : 'Columna'} ${w.heightM} m</div>`,
        onDrag: (p) => {
          const cur = live.current.floor.walls.find((x) => x.id === w.id);
          if (!cur) return;
          const dLat = p.lat - (cur.a.lat + cur.b.lat) / 2;
          const dLng = p.lng - (cur.a.lng + cur.b.lng) / 2;
          st.updateWall(w.id, { a: { lat: cur.a.lat + dLat, lng: cur.a.lng + dLng }, b: { lat: cur.b.lat + dLat, lng: cur.b.lng + dLng } });
        },
      });
    }
  }
  specs.push(...shapeMarkers(floor.markups, selectedId, editable && tool === 'select'));
  if (showNet) specs.push(...netMarkers(floor, net, selectedId, editable && tool === 'select', linkStart));
  if (selection?.kind === 'overlay' && editable) {
    const o = floor.overlays.find((x) => x.id === selection.id);
    if (o && !o.locked) {
      const center = imagePxToLatLng(o, [o.imageW / 2, o.imageH / 2]);
      specs.push({
        key: `ov:${o.id}:move`, at: center, html: '<div class="map-tag">✥ Mover plano</div>', draggable: true,
        onDrag: (p) => st.updateOverlay(o.id, { anchor: imagePxToLatLng({ ...o, anchor: p }, [-o.imageW / 2, -o.imageH / 2]) }),
      });
    }
  }
  if (calib) calib.pts.forEach((p, i) => specs.push({ key: `cal:${i}`, at: p, html: '<div class="handle"></div>' }));
  if (draft.length && tool !== 'enlace') draft.forEach((p, i) => specs.push({ key: `draft${i}`, at: p, html: '<div class="handle"></div>', inert: true }));
  useMarkers(map, specs);

  /* --- arrastrar desde el catálogo --- */
  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const productId = e.dataTransfer.getData('text/x-product');
    if (!productId || !map || readOnly) return;
    const rect = containerRef.current!.getBoundingClientRect();
    const ll = map.unproject([e.clientX - rect.left, e.clientY - rect.top]);
    const s = useStore.getState();
    const cam = defaultCamera(productId, { lat: ll.lat, lng: ll.lng }, project, floor);
    if (typeof cam === 'string') return s.showToast(cam);
    const id = s.addCamera(cam);
    s.select({ kind: 'camera', id });
  };

  const calOverlay = calib ? floor.overlays.find((o) => o.id === calib.overlayId) : undefined;

  return (
    <div className="relative h-full w-full" onDragOver={(e) => e.preventDefault()} onDrop={onDrop}>
      <div ref={containerRef} className="absolute inset-0" />
      <AddressSearch project={project} readOnly={readOnly} />
      <BaseSwitch project={project} readOnly={readOnly} />
      {tool !== 'select' && tool !== 'calibrar' && (
        <div className="absolute left-1/2 top-16 z-10 -translate-x-1/2 rounded-md bg-vt-ink px-3 py-1.5 text-xs text-white shadow">
          {TOOL_HINT[tool]} · <kbd>Esc</kbd> para salir
        </div>
      )}
      {calib && calOverlay && (
        <CalibrationCard
          pts={calib.pts}
          meters={calib.meters}
          setMeters={(m) => setCalib({ ...calib, meters: m })}
          satelliteM={calib.pts.length === 2 && project.base === 'mapa' ? distM(calib.pts[0], calib.pts[1]) : null}
          wasCalibrated={!!calOverlay.calibration}
          onCancel={() => { setCalib(null); st.setTool('select'); }}
          onConfirm={() => {
            const real = parseFloat(calib.meters.replace(',', '.'));
            if (!(real > 0) || calib.pts.length < 2) return;
            const p1 = latLngToImagePx(calOverlay, calib.pts[0]);
            const p2 = latLngToImagePx(calOverlay, calib.pts[1]);
            const mpp = metersPerPixelFromCalibration(p1, p2, real);
            // mantenemos P1 fijo en el mapa
            const anchor = imagePxToLatLng({ anchor: calib.pts[0], rotationDeg: calOverlay.rotationDeg, metersPerPixel: mpp }, [-p1[0], -p1[1]]);
            st.updateOverlay(calOverlay.id, { metersPerPixel: mpp, anchor, calibration: { p1, p2, realMeters: real } });
            st.showToast(`Plano calibrado: ${(mpp * 1000).toFixed(1)} mm por píxel`);
            setCalib(null);
            st.setTool('select');
          }}
        />
      )}
      <Legend
        summary={(() => {
          const ch = floor.devices.reduce((n, d) => n + 1 + (productFor(d)?.channels?.length ?? 0), 0);
          // Cada trozo en su propio texto, con singular y plural completos (para poder traducirlos)
          const n = floor.devices.length;
          const nm = floor.walls.filter((w) => w.kind !== 'columna').length;
          const nc = floor.walls.length - nm;
          return [
            n === 1 ? '1 cámara' : `${n} cámaras`,
            ch === 1 ? '1 canal' : `${ch} canales`,
            ...(floor.walls.length ? [nm === 1 ? '1 muro' : `${nm} muros`, nc === 1 ? '1 columna' : `${nc} columnas`] : []),
          ];
        })()}
        coords={`${centerInfo.lat.toFixed(5)}, ${centerInfo.lng.toFixed(5)}`}
      />
    </div>
  );
}

const TOOL_HINT: Record<Tool, string> = {
  select: '',
  columna: 'Columna: haz clic donde va cada columna (cuadrada; el tamaño y la altura se cambian en el panel)',
  muro: 'Muro: clic en cada esquina (los tramos se unen solos; los extremos cercanos se enganchan). Doble clic para terminar',
  regla: 'Regla: haz clic en dos puntos para medir',
  muneco: 'Muñeco: haz clic donde quieras situar el objetivo de la cámara seleccionada',
  texto: 'Texto: haz clic donde quieras la anotación',
  calibrar: '',
  linea: 'Línea: clic en cada punto; doble clic para terminar',
  poligono: 'Polígono: clic en cada vértice; doble clic (o clic en el primero) para cerrar',
  rectangulo: 'Rectángulo: clic en dos esquinas opuestas',
  circulo: 'Círculo: clic en el centro y luego en el borde',
  nodo: 'Red: haz clic donde va el equipo',
  enlace: 'Tramo: clic en el primer extremo (cámara o equipo) y luego en el segundo',
};

const SHAPE_TOOLS: Tool[] = ['linea', 'poligono', 'rectangulo', 'circulo'];
const NO_PTS: LatLng[] = [];
/** Enlace en curso: lo usan los marcadores (clic en una cámara o un nodo). */
let linkPick: ((id: string) => void) | null = null;

const NODE_ICON: Record<NetNode['kind'], string> = {
  rack: '<path d="M6 3h12v18H6zM6 8h12M6 13h12"/>',
  caja: '<path d="M4 7h16v12H4zM4 7l3-3h10l3 3"/>',
  switch: '<path d="M3 9h18v6H3zM6 12h1M9 12h1M12 12h1M15 12h1"/>',
  radio: '<path d="M12 21V11M8 21h8M7 4a7 7 0 000 10M17 4a7 7 0 010 10"/><circle cx="12" cy="9" r="2"/>',
};

/* --- marcadores de la red: equipos y etiqueta de cada tramo --- */
function netMarkers(floor: Floor, net: NetworkReport, selectedId: string | null, canMove: boolean, linkStart: string | null): MarkerSpec[] {
  const st = useStore.getState();
  const out: MarkerSpec[] = [];
  const badRefs = new Set(net.issues.filter((i) => i.level === 'error').map((i) => i.ref));
  for (const n of floor.nodes ?? []) {
    out.push({
      key: `nd:${n.id}`, at: n.position, draggable: canMove,
      html: `<div class="net-node ${selectedId === n.id ? 'selected' : ''} ${linkStart === n.id ? 'pick' : ''} ${badRefs.has(n.id) ? 'bad' : ''}" title="${esc(NET_KIND_LABEL[n.kind])}"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${NODE_ICON[n.kind]}</svg>${esc(n.label)}</div>`,
      onClick: () => (useStore.getState().tool === 'enlace' ? linkPick?.(n.id) : st.select({ kind: 'node', id: n.id })),
      onDrag: (p) => st.updateNode(n.id, { position: p }),
    });
  }
  for (const li of net.links.values()) {
    if (!li.a || !li.b) continue;
    const mid = { lat: (li.a.position.lat + li.b.position.lat) / 2, lng: (li.a.position.lng + li.b.position.lng) / 2 };
    const len = li.link.medium === 'radio' ? (li.straightM >= 1000 ? `${(li.straightM / 1000).toLocaleString('es-ES', { maximumFractionDigits: 2 })} km` : fmtM(li.straightM, 0)) : fmtM(li.cableM, 0);
    const color = li.issues.some((x) => x.level === 'error') ? '#dc2626' : MEDIUM_COLOR[li.link.medium];
    out.push({
      key: `ln:${li.link.id}`, at: mid,
      html: `<div class="map-tag light" style="border-left:4px solid ${color}${selectedId === li.link.id ? ';outline:2px solid #ca181a' : ''}" title="${esc(MEDIUM_LABEL[li.link.medium])}">${len}${li.mbps ? ` · ${Math.round(li.mbps)} Mbps` : ''}</div>`,
      onClick: () => st.select({ kind: 'link', id: li.link.id }),
    });
  }
  return out;
}

/* --- figuras de dibujo: medida y tiradores de la seleccionada --- */
function shapeMarkers(markups: Markup[], selectedId: string | null, editable: boolean): MarkerSpec[] {
  const st = useStore.getState();
  const out: MarkerSpec[] = [];
  for (const m of markups) {
    if (m.id !== selectedId || !['linea', 'poligono', 'rectangulo', 'circulo'].includes(m.kind)) continue;
    const meas = shapeMeasure(m);
    if (meas) out.push({ key: `sh:${m.id}:tag`, at: meas.at, html: `<div class="map-tag light">${meas.text}</div>` });
    if (!editable) continue;
    m.points.forEach((pt, i) =>
      out.push({
        key: `sh:${m.id}:${i}`, at: pt, html: '<div class="handle square"></div>', draggable: true,
        onDrag: (p) => {
          // Círculo: mover el centro arrastra también el borde
          const cur = useStore.getState().projects.find((x) => x.id === useStore.getState().openProjectId)?.floors[0].markups.find((x) => x.id === m.id);
          if (!cur) return;
          let pts = cur.points.map((q, j) => (j === i ? p : q));
          if (cur.kind === 'circulo' && i === 0) pts = [p, { lat: cur.points[1].lat + p.lat - cur.points[0].lat, lng: cur.points[1].lng + p.lng - cur.points[0].lng }];
          st.updateMarkup(m.id, { points: pts });
        },
      }),
    );
  }
  return out;
}

/* --- marcadores de una cámara --- */
function cameraMarkers(main: CameraState, selected: boolean, editable: boolean, tool: Tool, lens?: { st: CameraState; index: number }, picked = false): MarkerSpec[] {
  const st = useStore.getState();
  const { cam: mainCam, product: mainProduct } = main;
  // Los tiradores (alcance y apertura) van sobre la lente seleccionada; el muñeco, sobre el canal 1
  const cs = lens?.st ?? main;
  const { cam, product, optics } = cs;
  const apply = (patch: { displayRange?: PlacedCamera['displayRange']; focalMm?: number }) => {
    if (!lens) return st.updateCamera(mainCam.id, patch);
    const list = [...(mainCam.channels ?? [])];
    list[lens.index] = { ...list[lens.index], ...patch };
    st.updateCamera(mainCam.id, { channels: list });
  };
  const n = mainCam.label.replace(/\D/g, '');
  const canMove = editable && !mainCam.locked && tool === 'select';
  const out: MarkerSpec[] = [
    {
      key: `cam:${mainCam.id}`,
      at: mainCam.position,
      draggable: canMove,
      html: `<div class="cam-marker ${mainProduct.category} ${selected ? 'selected' : ''} ${picked ? 'pick' : ''}" title="${FORM_NAME[mainProduct.form]}">${cameraIconSvg(mainProduct.form, 18, '#fff', 2)}</div><span class="cam-num">${n}</span><div class="cam-label">${esc(mainCam.label)} · ${esc(refOf(mainProduct))}${lens ? ` · lente ${lens.index + 2}` : ''}</div>`,
      onClick: () => (useStore.getState().tool === 'enlace' ? linkPick?.(mainCam.id) : st.select({ kind: 'camera', id: mainCam.id })),
      onDrag: (p) => st.updateCamera(mainCam.id, { position: p }),
    },
  ];
  if (!selected) return out;
  if (canMove) {
    // Tirador de alcance: se desliza por el eje del haz (sin pasar del máximo con el zoom actual) y se
    // engancha a las distancias DORI. Doble clic: alcance completo. El giro se hace arrastrando el haz.
    const LBL: Record<string, string> = { D: 'Detección', O: 'Observación', R: 'Reconocimiento', I: 'Identificación' };
    const tag = cs.shownLevel ? `${LBL[cs.shownLevel]} ${fmtM(cs.shownM, 0)}` : cs.shownM >= optics.reachM - 0.01 ? `Máx. ${fmtM(cs.shownM, 0)}` : fmtM(cs.shownM, 0);
    out.push({
      key: `rng:${cam.id}`,
      at: dest(cam.position, cs.shownM, cam.bearingDeg),
      html: `<div class="handle" title="Arrastra por el eje para mostrar menos alcance (doble clic: completo)"></div><div class="map-tag light" style="position:absolute;left:10px;top:-28px">${tag}</div>`,
      draggable: true,
      onDrag: (p) => {
        const max = optics.reachM;
        const along = distM(cam.position, p) * Math.cos((angleDiff(cam.bearingDeg, bearingDeg(cam.position, p)) * Math.PI) / 180);
        const d = Math.max(1, Math.min(max, along));
        const tol = Math.max(1, max * 0.04);
        if (max - d < tol) return apply({ displayRange: undefined });
        const lvl = (['I', 'R', 'O', 'D'] as const).find((k) => optics.dori[k] < max && Math.abs(optics.dori[k] - d) < tol);
        apply({ displayRange: lvl ? { level: lvl } : { m: Math.round(d * 10) / 10 } });
      },
      onDragEnd: () => st.updateCamera(mainCam.id, {}), // fuerza a recolocar el tirador sobre el eje
      onDblClick: () => apply({ displayRange: undefined }),
    });
    const vari = product.lens.maxMm > product.lens.minMm;
    if (vari) {
      for (const side of [-1, 1]) {
        out.push({
          key: `ap:${cam.id}:${side}`,
          at: dest(cam.position, cs.shownM, cam.bearingDeg + (side * optics.hfovDeg) / 2),
          html: '<div class="handle square" title="Abrir / cerrar ángulo (focal)"></div>',
          draggable: true,
          onDrag: (p) => {
            const half = Math.abs(angleDiff(cam.bearingDeg, bearingDeg(cam.position, p)));
            const hMin = hfovAtFocal(product, product.lens.maxMm);
            const hMax = hfovAtFocal(product, product.lens.minMm);
            const hf = Math.min(hMax, Math.max(hMin, half * 2));
            apply({ focalMm: Math.round(focalForHfov(product, hf) * 10) / 10 });
          },
        });
      }
    }
  }
  if (!lens) {
    out.push({
      key: `tg:${mainCam.id}`,
      at: main.targetPos,
      draggable: editable,
      html: `<div class="target-marker ${main.obstructed ? 'obstructed' : ''}">${PERSON_SVG}</div><div class="map-tag" style="position:absolute;left:34px;top:5px">${fmtM(main.targetDistM)}${main.obstructed ? ' · Obstruido' : ''}</div>`,
      onDrag: (p) => st.updateCamera(mainCam.id, { targetDistanceM: distM(mainCam.position, p), targetBearingDeg: bearingDeg(mainCam.position, p) }),
    });
  }
  return out;
}

/* --- búsqueda de dirección (Nominatim) --- */
function AddressSearch({ project, readOnly }: { project: Project; readOnly: boolean }) {
  const [q, setQ] = useState(project.address ?? '');
  const [results, setResults] = useState<{ display_name: string; lat: string; lon: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const last = useRef(0);
  if (project.base !== 'mapa') return null;

  const go = (lat: number, lng: number, address?: string) => {
    mapRef.current?.flyTo({ center: [lng, lat], zoom: 18 });
    setResults([]);
    if (address && !readOnly) useStore.getState().updateProject(project.id, { address });
  };
  const search = async () => {
    const m = q.match(/^\s*(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)\s*$/);
    if (m) return go(parseFloat(m[1]), parseFloat(m[2]));
    if (!q.trim() || Date.now() - last.current < 1100) return; // Nominatim: máx. 1 petición/s
    last.current = Date.now();
    setBusy(true);
    try {
      const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=5&accept-language=es&q=${encodeURIComponent(q)}`);
      const data = await r.json();
      setResults(data);
      if (!data.length) useStore.getState().showToast('Sin resultados para esa dirección');
    } catch {
      useStore.getState().showToast('No se pudo consultar Nominatim');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="absolute left-16 top-3 z-10 w-80">
      <div className="flex rounded-md bg-white shadow">
        <input
          className="flex-1 rounded-l-lg px-3 py-2 text-sm outline-none"
          placeholder="Dirección o coordenadas (lat, lng)"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && search()}
        />
        <button className="rounded-r-md px-3 font-title text-sm font-semibold text-vt-red" onClick={search} disabled={busy}>
          {busy ? '…' : 'Buscar'}
        </button>
      </div>
      {results.length > 0 && (
        <ul className="mt-1 max-h-64 overflow-auto rounded-lg bg-white text-sm shadow-lg">
          {results.map((r, i) => (
            <li key={i}>
              <button className="w-full px-3 py-2 text-left hover:bg-slate-100" onClick={() => go(parseFloat(r.lat), parseFloat(r.lon), r.display_name)}>
                {r.display_name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function CalibrationCard(p: {
  pts: LatLng[];
  meters: string;
  setMeters: (m: string) => void;
  satelliteM: number | null;
  wasCalibrated: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const real = parseFloat(p.meters.replace(',', '.'));
  const diff = p.satelliteM && real > 0 ? Math.abs(p.satelliteM - real) / real : null;
  return (
    <div className="absolute left-1/2 top-14 z-20 w-[420px] -translate-x-1/2 rounded-xl bg-white p-4 shadow-xl">
      <div className="mb-2 flex items-center gap-2 text-sm">
        <span className="rounded-full bg-blue-700 px-2 py-0.5 text-xs font-semibold text-white">Paso {p.pts.length < 2 ? 1 : 2} de 2</span>
        <b>{p.pts.length < 2 ? `Marca ${p.pts.length === 0 ? 'el primer' : 'el segundo'} punto de una cota conocida del plano` : 'Escribe la medida real de esa cota'}</b>
      </div>
      {p.pts.length === 2 && (
        <>
          <div className="flex items-center gap-2">
            <input autoFocus className="input" placeholder="60,00" value={p.meters} onChange={(e) => p.setMeters(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && p.onConfirm()} />
            <span className="text-sm text-slate-500">metros</span>
          </div>
          {p.satelliteM != null && diff != null && (
            <div className={`mt-2 rounded-lg p-2 text-xs ${!p.wasCalibrated ? 'bg-slate-50 text-slate-600' : diff <= 0.03 ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-800'}`}>
              Sobre el satélite esos puntos miden {fmtM(p.satelliteM, 2)} ({(diff * 100).toFixed(1)} % de diferencia).
              {p.wasCalibrated
                ? diff <= 0.03 ? ' Coincide con el mapa.' : ' Atención: supera el 3 %, revisa la cota o la posición del plano.'
                : ' Es la primera calibración: después sitúa y gira el plano sobre el satélite y vuelve a comprobar.'}
            </div>
          )}
        </>
      )}
      <div className="mt-3 flex justify-end gap-2">
        <button className="btn-ghost" onClick={p.onCancel}>Cancelar</button>
        <button className="btn-primary" disabled={p.pts.length < 2 || !(real > 0)} onClick={p.onConfirm}>Confirmar escala</button>
      </div>
    </div>
  );
}

const BASES: { id: Project['baseLayer']; label: string }[] = [
  { id: 'mapa', label: 'Mapa' },
  { id: 'satelite', label: 'Satélite' },
  { id: 'plano', label: 'Plano' },
  { id: 'blanco', label: 'En blanco' },
];

/** Selector de fondo (mapa, satélite, plano, en blanco), arriba a la derecha. */
function BaseSwitch({ project, readOnly }: { project: Project; readOnly: boolean }) {
  return (
    <div className="absolute right-14 top-3 z-10 flex rounded-md bg-white p-1 font-title text-[14px] font-semibold shadow">
      {BASES.filter((b) => project.base === 'mapa' || b.id === 'plano' || b.id === 'blanco').map((b) => (
        <button
          key={b.id}
          disabled={readOnly}
          onClick={() => useStore.getState().updateProject(project.id, { baseLayer: b.id })}
          className={`rounded px-3 py-1 ${project.baseLayer === b.id ? 'bg-vt-red text-white' : 'text-[#8a8a8a] hover:text-vt-ink'}`}
        >
          {b.label}
        </button>
      ))}
    </div>
  );
}

function Legend({ summary, coords }: { summary: string[]; coords: string }) {
  const items: [string, string, string?][] = [
    ['Identificación', '#16a34a'], ['Reconocimiento', '#2563eb'], ['Observación', '#eab308'], ['Detección', '#f97316'],
    ['IR', '#dc2626', 'dash'], ['Zona ciega', '#94a3b8'], ['Sombra', '#0f172a'], ['Analítica', '#7c3aed'],
  ];
  return (
    <div className="pointer-events-none absolute bottom-3 left-3 right-44 z-10 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-md bg-white px-4 py-2 text-xs text-vt-ink shadow">
      <b className="font-title text-[14px]">{summary.map((t, i) => <span key={i}>{i ? ' · ' : ''}<span>{t}</span></span>)}</b>
      {items.map(([l, c, k]) => (
        <span key={l} className="flex items-center gap-1">
          {k === 'dash' ? <span className="w-4 border-t-2 border-dashed" style={{ borderColor: c }} /> : <span className="h-2.5 w-2.5 rounded-sm" style={{ background: c }} />}
          {l}
        </span>
      ))}
      <span className="ml-auto text-[11px] text-[#9a9a9a]">{coords}</span>
    </div>
  );
}

