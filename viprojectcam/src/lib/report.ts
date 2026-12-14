import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { GeoJSONSource, Map as MlMap } from 'maplibre-gl';
import type { LatLng, Project, User } from '../types';
import { CATEGORY_LABEL, FORM_LABEL, refOf } from '../data/catalog';
import { buildScene, sceneBounds, type CameraState } from './scene';
import { DORI_COLOR, DORI_LABEL, DORI_ORDER, DORI_PPM, SOURCE_LABEL, cardinal, platePixels, tiltText } from './optics';
import { distM, fmtM, overlayCorners } from './geo';
import { analyzeNetwork, fresnelM, radioOf, radioProfile, type RadioProfile } from './network';
import { MEDIUM_LABEL, NET_KIND_LABEL, netProduct } from '../data/network';
import { sideViewSvg } from './sideView';
import { budgetLines } from './budget';
import { mapRef, waitIdle } from './mapRef';
import { safeName } from './projectFile';
import visiotechLogo from '../assets/logo-visiotech.svg?raw';
import { thumbUrl } from '../components/ProductThumb';
import { track } from '../api';
import { tr } from '../i18n';

/** Colores de la web de Visiotech. */
const RED: [number, number, number] = [202, 24, 26];
const INK: [number, number, number] = [77, 77, 77];
const NAVY = RED; // cabeceras de tabla
let LOGO: string | null = null;
const PAGE_W = 297;
const PAGE_H = 210;
const f1 = (n: number) => (Number.isFinite(n) ? n.toLocaleString('es-ES', { maximumFractionDigits: 1 }) : '-');

/* ---------- capturas del mapa ---------- */

interface Snapshot { url: string; w: number; h: number }

async function captureMap(map: MlMap, project: Project, bounds: [[number, number], [number, number]], focusId: string | null): Promise<Snapshot> {
  const floor = project.floors[0];
  const scene = buildScene(floor, { dori: true, ir: true, ciega: true, sombras: true, analitica: true, focusId, project });
  for (const k of ['ptzRing', 'chFill', 'chEdge', 'bands', 'analytics', 'blind', 'shadows', 'outlines', 'clipped', 'analyticsEdge', 'ir', 'walls', 'rulers', 'rulerEnds', 'targets'] as const) {
    (map.getSource(k) as GeoJSONSource).setData(scene[k]);
  }
  map.fitBounds(bounds, { padding: 60, animate: false, maxZoom: 20.5 });
  await waitIdle(map);
  await new Promise((r) => requestAnimationFrame(() => r(null)));

  const src = map.getCanvas();
  // Posición: píxeles CSS → píxeles del lienzo (dpr). Tamaño: algo mayor que en pantalla, porque la
  // captura se reduce al maquetar (k). Antes se usaba k también para la posición y los marcadores se descolocaban.
  const dpr = src.width / map.getContainer().clientWidth;
  const k = dpr * 1.5;
  const c = document.createElement('canvas');
  c.width = src.width;
  c.height = src.height;
  const g = c.getContext('2d')!;
  g.drawImage(src, 0, 0);

  // Marcadores (en el mapa son HTML y no salen en el canvas)
  for (const s of scene.states) {
    if (s.cam.parentId) continue; // la térmica del ángulo ciego va en el mismo poste que su principal
    const p0 = map.project([s.cam.position.lng, s.cam.position.lat]);
    const p = { x: (p0.x * dpr) / k, y: (p0.y * dpr) / k };
    const dim = focusId && focusId !== s.cam.id;
    g.globalAlpha = dim ? 0.45 : 1;
    g.beginPath();
    g.arc(p.x * k, p.y * k, 13 * k, 0, Math.PI * 2);
    g.fillStyle = s.product.category === 'termica' ? '#7c3aed' : s.product.category === 'lpr' ? '#0369a1' : '#0b1633';
    g.fill();
    g.lineWidth = 3 * k;
    g.strokeStyle = '#fff';
    g.stroke();
    g.fillStyle = '#fff';
    g.font = `600 ${12 * k}px Inter, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(s.cam.label.replace(/\D/g, ''), p.x * k, p.y * k + 0.5);
    if (focusId === s.cam.id) {
      const t0 = map.project([s.targetPos.lng, s.targetPos.lat]);
      const t = { x: (t0.x * dpr) / k, y: (t0.y * dpr) / k };
      g.beginPath();
      g.arc(t.x * k, t.y * k, 9 * k, 0, Math.PI * 2);
      g.fillStyle = '#fff';
      g.fill();
      g.strokeStyle = s.obstructed ? '#dc2626' : '#1d4ed8';
      g.stroke();
      g.fillStyle = '#0b1633';
      g.fillText('P', t.x * k, t.y * k + 0.5);
    }
  }
  g.globalAlpha = 1;
  // Red: longitud de cada tramo y etiqueta de cada equipo (en el mapa son HTML)
  const net = analyzeNetwork(project, floor);
  for (const li of net.links.values()) {
    if (!li.a || !li.b) continue;
    const a = map.project([li.a.position.lng, li.a.position.lat]);
    const b = map.project([li.b.position.lng, li.b.position.lat]);
    const len = li.link.medium === 'radio' ? kmTxt(li.straightM) : fmtM(li.cableM, 0);
    label(g, len, ((a.x + b.x) / 2) * dpr, ((a.y + b.y) / 2) * dpr, k * 0.85);
  }
  for (const n of floor.nodes ?? []) {
    const p0 = map.project([n.position.lng, n.position.lat]);
    const x = p0.x * dpr;
    const y = p0.y * dpr;
    g.font = `700 ${11 * k}px Inter, sans-serif`;
    const w = g.measureText(n.label).width + 12 * k;
    g.fillStyle = '#fff';
    g.strokeStyle = n.kind === 'radio' ? '#7c3aed' : '#0b1633';
    g.lineWidth = 2 * k;
    g.beginPath();
    g.roundRect(x - w / 2, y - 10 * k, w, 20 * k, 5 * k);
    g.fill();
    g.stroke();
    g.fillStyle = '#0b1633';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(n.label, x, y + 0.5);
  }
  // Medidas de la regla
  for (const m of floor.markups.filter((x) => x.kind === 'regla' && x.points.length === 2)) {
    const a = map.project([m.points[0].lng, m.points[0].lat]);
    const b = map.project([m.points[1].lng, m.points[1].lat]);
    label(g, `${f1(distM(m.points[0], m.points[1]))} m`, ((a.x + b.x) / 2) * dpr, ((a.y + b.y) / 2) * dpr, k);
  }
  // Norte
  g.fillStyle = 'rgba(255,255,255,.9)';
  g.fillRect(c.width - 44 * k, 10 * k, 34 * k, 40 * k);
  g.fillStyle = '#0b1633';
  g.beginPath();
  g.moveTo(c.width - 27 * k, 16 * k);
  g.lineTo(c.width - 35 * k, 34 * k);
  g.lineTo(c.width - 19 * k, 34 * k);
  g.fill();
  g.font = `700 ${11 * k}px Inter, sans-serif`;
  g.fillText('N', c.width - 27 * k, 43 * k);
  // Escala
  const cssW = map.getContainer().clientWidth;
  const cssH = map.getContainer().clientHeight;
  const p0 = map.unproject([cssW / 2, cssH - 20]);
  const p1 = map.unproject([cssW / 2 + 100, cssH - 20]);
  const mPer100 = distM({ lat: p0.lat, lng: p0.lng }, { lat: p1.lat, lng: p1.lng });
  const nice = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000].find((v) => v >= mPer100) ?? 1000;
  const barPx = (nice / mPer100) * 100 * (k / 1.5);
  g.fillStyle = 'rgba(255,255,255,.9)';
  g.fillRect(c.width - barPx - 30 * k, c.height - 34 * k, barPx + 20 * k, 26 * k);
  g.fillStyle = '#0b1633';
  g.fillRect(c.width - barPx - 20 * k, c.height - 14 * k, barPx, 3 * k);
  g.font = `600 ${10 * k}px Inter, sans-serif`;
  g.fillText(`${nice} m`, c.width - barPx / 2 - 20 * k, c.height - 24 * k);

  return { url: c.toDataURL('image/jpeg', 0.9), w: c.width, h: c.height };
}

const kmTxt = (m: number) => (m >= 1000 ? `${(m / 1000).toLocaleString('es-ES', { maximumFractionDigits: 2 })} km` : fmtM(m, 0));

/** Todo lo que hay en el plano además de las cámaras: equipos de red, figuras, muros y el plano subido. */
function extraPoints(project: Project): LatLng[] {
  const f = project.floors[0];
  const pts: LatLng[] = [...(f.nodes ?? []).map((n) => n.position), ...f.markups.flatMap((m) => m.points), ...f.walls.flatMap((w) => [w.a, w.b])];
  for (const o of f.overlays) if (o.calibration || project.base === 'plano') pts.push(...overlayCorners(o));
  return pts;
}

/** Perfil de un radioenlace dibujado en un lienzo (como el del panel del tramo). */
function profileImage(p: RadioProfile, aLabel: string, bLabel: string): Snapshot {
  const W = 900;
  const H = 300;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, W, H);
  const N = 60;
  const line = (d: number) => p.ha + ((p.hb - p.ha) * d) / p.D;
  const zone = Array.from({ length: N + 1 }, (_, i) => {
    const d = (p.D * i) / N;
    const r = i === 0 || i === N ? 0 : fresnelM(d, p.D - d, p.ghz);
    return { d, up: line(d) + r, lo: line(d) - r, lo60: line(d) - 0.6 * r };
  });
  const zs = [...p.pts.map((x) => x.g), ...p.walls.map((w) => w.top), ...zone.map((z) => z.up), ...zone.map((z) => z.lo)];
  const yMin = Math.min(...zs) - 2;
  const yMax = Math.max(...zs) + 4;
  const X = (d: number) => 16 + (d / Math.max(p.D, 1)) * (W - 32);
  const Y = (z: number) => H - 10 - ((z - yMin) / (yMax - yMin)) * (H - 50);
  const bad = (d: number, top: number) => top > line(d) - 0.6 * fresnelM(Math.max(d, 0.1), Math.max(p.D - d, 0.1), p.ghz);
  // zona de Fresnel
  g.beginPath();
  zone.forEach((z, i) => (i ? g.lineTo(X(z.d), Y(z.up)) : g.moveTo(X(z.d), Y(z.up))));
  [...zone].reverse().forEach((z) => g.lineTo(X(z.d), Y(z.lo)));
  g.closePath();
  g.fillStyle = 'rgba(124,58,237,0.12)';
  g.fill();
  g.setLineDash([8, 5]);
  g.strokeStyle = 'rgba(124,58,237,0.7)';
  g.lineWidth = 2;
  g.beginPath();
  zone.forEach((z, i) => (i ? g.lineTo(X(z.d), Y(z.lo60)) : g.moveTo(X(z.d), Y(z.lo60))));
  g.stroke();
  g.setLineDash([]);
  // suelo
  g.beginPath();
  g.moveTo(X(0), H);
  for (const x of p.pts) g.lineTo(X(x.d), Y(x.g));
  g.lineTo(X(p.D), H);
  g.closePath();
  g.fillStyle = 'rgba(168,162,158,0.5)';
  g.fill();
  g.strokeStyle = '#57534e';
  g.lineWidth = 2;
  g.stroke();
  for (const w of p.walls) { g.fillStyle = bad(w.d, w.top) ? '#dc2626' : '#44403c'; g.fillRect(X(w.d) - 4, Y(w.top), 8, Math.max(2, Y(w.g) - Y(w.top))); }
  g.fillStyle = '#dc2626';
  for (const x of p.pts.slice(1, -1)) if (bad(x.d, x.g)) g.fillRect(X(x.d) - 3, Y(x.g) - 8, 7, 8);
  // mástiles y línea de vista
  g.strokeStyle = '#0b1633';
  g.lineWidth = 6;
  g.beginPath(); g.moveTo(X(0), Y(p.pts[0].g)); g.lineTo(X(0), Y(p.ha)); g.stroke();
  g.beginPath(); g.moveTo(X(p.D), Y(p.pts[p.pts.length - 1].g)); g.lineTo(X(p.D), Y(p.hb)); g.stroke();
  g.strokeStyle = p.worst < 0 ? '#dc2626' : '#7c3aed';
  g.lineWidth = 3;
  g.beginPath(); g.moveTo(X(0), Y(p.ha)); g.lineTo(X(p.D), Y(p.hb)); g.stroke();
  g.fillStyle = '#0b1633';
  g.font = '600 22px Inter, sans-serif';
  g.textBaseline = 'top';
  g.textAlign = 'left';
  g.fillText(`${aLabel} · ${Math.round(p.ha)} m`, X(0) + 8, 8);
  g.textAlign = 'right';
  g.fillText(`${bLabel} · ${Math.round(p.hb)} m`, X(p.D) - 8, 8);
  return { url: c.toDataURL('image/jpeg', 0.9), w: W, h: H };
}

function label(g: CanvasRenderingContext2D, text: string, x: number, y: number, k: number) {
  g.font = `600 ${11 * k}px Inter, sans-serif`;
  const w = g.measureText(text).width + 10 * k;
  g.fillStyle = '#fff';
  g.fillRect(x - w / 2, y - 9 * k, w, 18 * k);
  g.fillStyle = '#0b1633';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, x, y);
}

function svgToPng(svg: string, w: number, h: number, scale = 3): Promise<string> {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = w * scale;
      c.height = h * scale;
      const g = c.getContext('2d')!;
      g.scale(scale, scale);
      g.drawImage(img, 0, 0, w, h);
      res(c.toDataURL('image/png'));
    };
    img.onerror = () => rej(new Error('No se pudo dibujar la vista lateral'));
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  });
}

/** Foto del producto como JPEG (fondo blanco) para el PDF, o null si no hay o no carga. */
async function thumbData(p: CameraState['product']): Promise<{ url: string; w: number; h: number } | null> {
  const src = thumbUrl(p);
  if (!src) return null;
  try {
    const blob = await (await fetch(src)).blob();
    const bmp = await createImageBitmap(blob);
    const c = document.createElement('canvas');
    c.width = bmp.width;
    c.height = bmp.height;
    const g = c.getContext('2d')!;
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(bmp, 0, 0);
    return { url: c.toDataURL('image/jpeg', 0.9), w: c.width, h: c.height };
  } catch {
    return null;
  }
}

/** autoTable con la cabecera y las celdas traducidas. */
function autoTableT(doc: jsPDF, opts: Parameters<typeof autoTable>[1]) {
  const tx = (v: unknown): unknown => (typeof v === 'string' ? tr(v) : Array.isArray(v) ? v.map(tx) : v);
  autoTable(doc, { ...opts, head: tx(opts.head) as typeof opts.head, body: tx(opts.body) as typeof opts.body });
}

/* ---------- maquetación ---------- */

function fitImage(doc: jsPDF, s: Snapshot, x: number, y: number, maxW: number, maxH: number) {
  const r = Math.min(maxW / s.w, maxH / s.h);
  const w = s.w * r;
  const h = s.h * r;
  doc.setDrawColor(227, 227, 227);
  doc.rect(x, y, maxW, maxH);
  doc.addImage(s.url, 'JPEG', x + (maxW - w) / 2, y + (maxH - h) / 2, w, h);
}

function header(doc: jsPDF, project: Project, title: string, page: number, total: number) {
  // Cabecera blanca con el logo de Visiotech y una línea roja, como la web
  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, PAGE_W, 15, 'F');
  if (LOGO) doc.addImage(LOGO, 'PNG', 10, 4.5, 32.5, 6.5);
  doc.setDrawColor(227, 227, 227);
  doc.line(46, 4, 46, 11.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...INK);
  doc.text('Viproject', 49, 9.4);
  doc.setTextColor(...RED);
  doc.text('cam', 49 + doc.getTextWidth('Viproject'), 9.4);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...INK);
  doc.text(`${project.name}  ·  ${title}`, PAGE_W / 2, 9.4, { align: 'center' });
  doc.setTextColor(140, 140, 140);
  doc.text(`${page} / ${total}`, PAGE_W - 10, 9.4, { align: 'right' });
  doc.setFillColor(...RED);
  doc.rect(0, 15, PAGE_W, 0.9, 'F');
  // Pie
  doc.setFontSize(7);
  doc.setTextColor(150, 150, 150);
  doc.text('Visiotech · Viprojectcam', PAGE_W - 10, PAGE_H - 3, { align: 'right' });
  doc.setTextColor(...INK);
}

function kv(doc: jsPDF, rows: [string, string][], x: number, y: number, w: number, lh = 5.2) {
  doc.setFontSize(8.5);
  for (const [k, v] of rows) {
    doc.setTextColor(140, 140, 140);
    doc.text(k, x, y);
    doc.setTextColor(...INK);
    doc.setFont('helvetica', 'bold');
    doc.text(v, x + w, y, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    y += lh;
  }
  return y;
}

function subTitle(doc: jsPDF, t: string, x: number, y: number) {
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...RED);
  doc.text(t.toUpperCase(), x, y);
  doc.setTextColor(...INK);
  doc.setFont('helvetica', 'normal');
  return y + 5;
}

const lensOf = (s: CameraState) =>
  s.product.lens.maxMm > s.product.lens.minMm ? `${f1(s.optics.focalMm)} mm (${s.product.lens.minMm}-${s.product.lens.maxMm})` : `${s.product.lens.minMm} mm`;
const keyRange = (s: CameraState) =>
  s.analytics
    ? `Analítica ${f1(s.analytics.reachM)} m`
    : s.optics.isThermal && s.product.thermal ? `Det. persona ${s.product.thermal.johnson.det[0]} m (Johnson)` : `D ${f1(s.optics.dori.D)} / I ${f1(s.optics.dori.I)} m`;

/* ---------- informe ---------- */

/** Páginas que se incluyen en el informe (por defecto, todas). */
export interface ReportPages { general: boolean; resumen: boolean; red?: boolean; cams: string[] | 'all' }

export async function generateReport(
  project: Project, author: User | undefined, onProgress?: (msg: string) => void,
  opts: { pages?: ReportPages; output?: 'save' | 'blob' } = {},
): Promise<Blob | undefined> {
  const pages = opts.pages ?? { general: true, resumen: true, cams: 'all' };
  const map = mapRef.current;
  if (!map) throw new Error('Abre el editor del proyecto para generar el informe');
  const floor = project.floors[0];
  const scene = buildScene(floor, { dori: true, ir: true, ciega: true, sombras: true, analitica: true, project });
  const states = scene.states;
  const saved = { center: map.getCenter(), zoom: map.getZoom() };
  const camStates = pages.cams === 'all' ? states : states.filter((s) => (pages.cams as string[]).includes(s.cam.id));
  const fl = project.floors[0];
  const hasNet = !!(fl.nodes?.length || fl.links?.length);
  const wantNet = hasNet && pages.red !== false;
  const total = (pages.general ? 1 : 0) + (pages.resumen ? 1 : 0) + (wantNet ? 1 : 0) + camStates.length;
  if (!total) throw new Error('Elige al menos una página');
  let pageNo = 0;
  const nextPage = () => { if (pageNo++ > 0) doc.addPage(); return pageNo; };
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  // Idioma: todo lo que se escribe en el PDF pasa por la traducción (lo no traducido queda en español)
  const tx = (v: unknown): unknown => (typeof v === 'string' ? tr(v) : Array.isArray(v) ? v.map(tx) : v);
  const rawText = doc.text.bind(doc);
  doc.text = ((t: string | string[], ...rest: unknown[]) => (rawText as (...a: unknown[]) => jsPDF)(tx(t), ...rest)) as typeof doc.text;
  const rawSplit = doc.splitTextToSize.bind(doc);
  doc.splitTextToSize = ((t: string, ...rest: unknown[]) => (rawSplit as (...a: unknown[]) => string[])(tr(t), ...rest)) as typeof doc.splitTextToSize;
  const date = new Date().toLocaleDateString('es-ES');
  if (!LOGO) LOGO = await svgToPng(visiotechLogo, 195, 39, 4).catch(() => null);

  try {
    let y = 0;
    /* 1 · Plano general */
    if (pages.general) {
    onProgress?.('Plano general…');
    const all = sceneBounds(states, undefined, extraPoints(project));
    const general = all ? await captureMap(map, project, all, null) : null;
    header(doc, project, 'Plano general', nextPage(), total);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(18);
    doc.text(project.name, 10, 25);
    doc.setFont('helvetica', 'normal');
    if (general) fitImage(doc, general, 10, 30, 200, 170);
    else { doc.setFontSize(10); doc.text('Plano vacío.', 12, 40); }
    y = kv(doc, [
      ['Cliente', project.client ?? '-'],
      ['Dirección', (project.address ?? (project.base === 'plano' ? 'Solo plano' : '-')).slice(0, 40)],
      ['Fecha', date],
      ['Autor', author?.name ?? '-'],
      ['Referencia', project.id.toUpperCase()],
    ], 216, 34, 71);
    y = subTitle(doc, `Cámaras (${states.length})`, 216, y + 4);
    doc.setFontSize(8.5);
    for (const s of states.slice(0, 18)) {
      doc.text(`${s.cam.label}  ${refOf(s.product)}`, 216, y);
      doc.setTextColor(140, 140, 140);
      doc.text(CATEGORY_LABEL[s.product.category], 287, y, { align: 'right' });
      doc.setTextColor(...INK);
      y += 4.8;
    }
    if (states.length > 18) { doc.text(`… y ${states.length - 18} más`, 216, y); y += 4.8; }
    y = subTitle(doc, 'Leyenda', 216, y + 4);
    const legend: [string, string][] = [
      ['Identificación (250 px/m)', DORI_COLOR.I], ['Reconocimiento (125 px/m)', DORI_COLOR.R],
      ['Observación (62,5 px/m)', DORI_COLOR.O], ['Detección (25 px/m)', DORI_COLOR.D],
      ['Alcance IR', '#dc2626'], ['Zona ciega', '#94a3b8'], ['Sombra de muro', '#0f172a'], ['Alcance con analítica', '#7c3aed'],
    ];
    doc.setFontSize(8);
    for (const [l, c] of legend) {
      doc.setFillColor(c);
      doc.rect(216, y - 2.6, 3.2, 3.2, 'F');
      doc.text(l, 222, y);
      y += 4.6;
    }

    }

    /* 2 · Resumen */
    if (pages.resumen) {
    onProgress?.('Resumen…');
    header(doc, project, 'Resumen', nextPage(), total);
    y = subTitle(doc, 'Cámaras', 10, 22);
    autoTableT(doc, {
      startY: y,
      margin: { left: 10, right: 10 },
      headStyles: { fillColor: NAVY, textColor: 255, fontStyle: 'bold' }, alternateRowStyles: { fillColor: [246, 246, 246] }, styles: { fontSize: 7.5, cellPadding: 1.4, textColor: INK, lineColor: [227, 227, 227] },
      head: [['Cn', 'Modelo', 'Tipo', 'Ubicación', 'Altura', 'Inclin.', 'Orientación', 'Lente', 'Alcance clave']],
      body: states.map((s) => [
        s.cam.label,
        refOf(s.product),
        `${CATEGORY_LABEL[s.product.category]} ${FORM_LABEL[s.product.form].toLowerCase()}`,
        `${s.cam.position.lat.toFixed(5)}, ${s.cam.position.lng.toFixed(5)}`,
        `${f1(s.cam.heightM)} m`,
        s.optics.usesTilt ? tiltText(s.optics.tiltDeg, f1) : 'PTZ',
        `${Math.round(s.cam.bearingDeg)}° ${cardinal(s.cam.bearingDeg)}`,
        lensOf(s),
        keyRange(s),
      ]),
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
    y = subTitle(doc, 'Listado de material (sin precios)', 10, y);
    autoTableT(doc, {
      startY: y,
      margin: { left: 10, right: 10 },
      headStyles: { fillColor: NAVY, textColor: 255, fontStyle: 'bold' }, alternateRowStyles: { fillColor: [246, 246, 246] }, styles: { fontSize: 7.5, cellPadding: 1.4, textColor: INK, lineColor: [227, 227, 227] },
      head: [['Categoría', 'Referencia', 'Descripción', 'Cámaras', 'Origen', 'Uds.']],
      body: budgetLines(project).filter((l) => l.units > 0).map((l) => [l.category, l.reference, l.description, l.cameras.join(', '), l.origin, String(l.units)]),
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
    const notes = states.filter((s) => s.cam.notes?.trim());
    if (notes.length && y < PAGE_H - 20) {
      y = subTitle(doc, 'Notas', 10, y);
      doc.setFontSize(8);
      for (const s of notes) {
        const lines = doc.splitTextToSize(`${s.cam.label}: ${s.cam.notes}`, PAGE_W - 20);
        doc.text(lines, 10, y);
        y += lines.length * 4;
        if (y > PAGE_H - 10) break;
      }
    }

    }

    /* 2b · Red de comunicaciones */
    if (wantNet) {
      onProgress?.('Red de comunicaciones…');
      header(doc, project, 'Red de comunicaciones', nextPage(), total);
      const rep = analyzeNetwork(project, fl);
      y = subTitle(doc, 'Tramos', 10, 22);
      autoTableT(doc, {
        startY: y,
        margin: { left: 10, right: 10 },
        headStyles: { fillColor: NAVY, textColor: 255, fontStyle: 'bold' }, alternateRowStyles: { fillColor: [246, 246, 246] }, styles: { fontSize: 7.5, cellPadding: 1.4, textColor: INK, lineColor: [227, 227, 227] },
        head: [['Tramo', 'Medio', 'Producto', 'Longitud', 'Vídeo', 'Capacidad', 'Visión / Fresnel', 'Estado']],
        body: [...rep.links.values()].map((li) => {
          const radio = li.link.medium === 'radio';
          const prod = radio ? '' : netProduct(li.link.productId)?.name ?? li.link.productId ?? '';
          const err = li.issues.some((x) => x.level === 'error');
          const fz = li.fresnelClear;
          return [
            `${li.a?.label ?? '?'} – ${li.b?.label ?? '?'}`,
            MEDIUM_LABEL[li.link.medium] ?? li.link.medium,
            prod,
            radio ? kmTxt(li.straightM) : `${fmtM(li.cableM, 0)} (recta ${fmtM(li.straightM, 0)})`,
            li.mbps ? `${Math.round(li.mbps)} Mbps` : '-',
            li.capacityMbps != null ? `~${Math.round(li.capacityMbps)} Mbps` : '-',
            !radio ? '-' : fz == null ? 'sin relieve' : fz < 0 ? 'sin visión directa' : `${Math.round(Math.min(fz, 1) * 100)} % despejada`,
            err ? 'error' : li.issues.length ? 'aviso' : 'correcto',
          ];
        }),
      });
      y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;
      const nodes = fl.nodes ?? [];
      if (nodes.length) {
        y = subTitle(doc, 'Equipos', 10, y);
        autoTableT(doc, {
          startY: y,
          margin: { left: 10, right: 10 },
          headStyles: { fillColor: NAVY, textColor: 255, fontStyle: 'bold' }, alternateRowStyles: { fillColor: [246, 246, 246] }, styles: { fontSize: 7.5, cellPadding: 1.4, textColor: INK, lineColor: [227, 227, 227] },
          head: [['Equipo', 'Tipo', 'Producto', 'Altura', 'Ubicación']],
          body: nodes.map((n) => [n.label, NET_KIND_LABEL[n.kind] ?? n.kind, netProduct(n.productId)?.name ?? n.productId, `${f1(n.heightM)} m`, `${n.position.lat.toFixed(5)}, ${n.position.lng.toFixed(5)}`]),
        });
        y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;
      }
      // Perfiles de los radioenlaces, dos por fila
      const radios = [...rep.links.values()].filter((li) => li.link.medium === 'radio' && li.a?.node && li.b?.node);
      let col = 0;
      let titled = false;
      for (const li of radios) {
        const ra = radioOf(li.a!.node!);
        const rb = radioOf(li.b!.node!);
        const pr = ra && rb ? radioProfile(project, fl, li.a!, li.b!, (ra.ghz + rb.ghz) / 2) : null;
        if (!pr) continue;
        if (col === 0 && y > PAGE_H - 62) break; // no cabe: el resto queda en la tabla
        if (!titled) { y = subTitle(doc, 'Perfil de los radioenlaces', 10, y); titled = true; }
        const x = 10 + col * 140;
        doc.setFontSize(8.5);
        doc.setFont('helvetica', 'bold');
        doc.text(`${li.a!.label} – ${li.b!.label} · ${kmTxt(pr.D)} · ${pr.worst < 0 ? 'sin visión directa' : `Fresnel ${Math.round(Math.max(0, Math.min(pr.worst, 1)) * 100)} %`}`, x, y + 3);
        doc.setFont('helvetica', 'normal');
        const img = profileImage(pr, li.a!.label, li.b!.label);
        doc.addImage(img.url, 'JPEG', x, y + 5, 135, 45);
        col = 1 - col;
        if (col === 0) y += 58;
      }
      if (col === 1) y += 58;
      const issues = [...new Map([...rep.issues, ...[...rep.links.values()].flatMap((li) => li.issues)].map((x) => [x.text, x])).values()];
      if (issues.length && y < PAGE_H - 16) {
        y = subTitle(doc, 'Validación', 10, y);
        doc.setFontSize(8);
        for (const it of issues) {
          const lines = doc.splitTextToSize(`${it.level === 'error' ? '✗' : '!'} ${it.text}`, PAGE_W - 20);
          if (y + lines.length * 3.6 > PAGE_H - 8) break;
          doc.setTextColor(it.level === 'error' ? 185 : 146, it.level === 'error' ? 28 : 64, it.level === 'error' ? 28 : 14);
          doc.text(lines, 10, y);
          y += lines.length * 3.6;
        }
        doc.setTextColor(...INK);
      }
    }

    /* 3 · Una página por cámara */
    for (let i = 0; i < camStates.length; i++) {
      const s = camStates[i];
      onProgress?.(`Cámara ${s.cam.label} (${i + 1}/${camStates.length})…`);
      const b = sceneBounds(states, [s.cam.id])!;
      const snap = await captureMap(map, project, b, s.cam.id);
      header(doc, project, `${s.cam.label} · ${refOf(s.product)}`, nextPage(), total);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(15);
      doc.text(`${s.cam.label} · ${refOf(s.product)}`, 10, 23);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(140, 140, 140);
      doc.text(`${s.product.brand} · ${CATEGORY_LABEL[s.product.category]}`, 10, 28);
      doc.setTextColor(...INK);
      fitImage(doc, snap, 10, 32, 150, 108);

      const o = s.optics;
      // Lo que se ve dibujado en el plano: el alzado y las distancias del informe se ajustan a ello
      const shown = s.shownM;
      const clip = (d: number) => Math.min(d, shown);
      const cut = shown < o.dori.D - 0.5;
      const cutWhy = s.cam.displayRange ? 'acortado a mano en el plano' : o.farM < o.dori.D ? `limitado por la inclinación (${tiltText(o.tiltDeg, f1)})` : '';
      const svW = 340, svH = 130;
      const sv = await svgToPng(sideViewSvg({
        heightM: s.cam.heightM, tiltDeg: o.tiltDeg, vfovDeg: o.vfovDeg, dori: { I: clip(o.dori.I), R: clip(o.dori.R), O: clip(o.dori.O), D: clip(o.dori.D) }, blindM: o.blindM, farM: Math.min(o.farM, shown),
        usesTilt: o.usesTilt, targetM: s.targetDistM, obstructed: s.obstructed, width: svW, height: svH,
      }), svW, svH);
      doc.addImage(sv, 'PNG', 10, 143, 150, (150 * svH) / svW);

      // Columna derecha
      const X = 168, W = 119;
      doc.setDrawColor(227, 227, 227);
      doc.setFillColor(241, 245, 249);
      doc.roundedRect(X, 32, 34, 28, 2, 2, 'FD');
      const photo = await thumbData(s.product);
      if (photo) {
        const r = Math.min(32 / photo.w, 26 / photo.h);
        doc.addImage(photo.url, 'JPEG', X + 1 + (32 - photo.w * r) / 2, 33 + (26 - photo.h * r) / 2, photo.w * r, photo.h * r);
      } else {
        doc.setFontSize(7);
        doc.setTextColor(148, 163, 184);
        doc.text('Foto de producto', X + 17, 47, { align: 'center' });
      }
      doc.setTextColor(...INK);
      y = subTitle(doc, 'Instalación', X + 38, 36);
      kv(doc, [
        ['Altura', `${f1(s.cam.heightM)} m`],
        ['Inclinación', o.usesTilt ? `${tiltText(o.tiltDeg, f1)}${o.tiltAuto ? ' (máxima útil)' : ''}` : 'PTZ (no aplica)'],
        ['Orientación', `${Math.round(s.cam.bearingDeg)}° ${cardinal(s.cam.bearingDeg)}`],
        ['Coordenadas', `${s.cam.position.lat.toFixed(5)}, ${s.cam.position.lng.toFixed(5)}`],
        ['Cielo en la imagen', s.sky ? `${Math.round(s.sky.withWallsPct)} %` : '-'],
              ], X + 38, y, W - 38, 4.6);
      y = subTitle(doc, 'Características', X, 68);
      y = kv(doc, [
        ['Resolución', `${s.product.resolution.mp} MP · ${s.product.resolution.w}x${s.product.resolution.h}`],
        ['Sensor', s.product.sensor],
        ['Lente', lensOf(s)],
        ['Ángulo horizontal', `${f1(o.hfovDeg)}°`],
        ['Alcance IR', s.product.irM && s.product.category !== 'termica' ? `${s.product.irM} m` : '-'],
        ['Forma', FORM_LABEL[s.product.form]],
      ], X, y, W, 4.6);

      if (o.isThermal && s.product.thermal) {
        if (cut) {
          doc.setFontSize(7.5);
          doc.setTextColor(...RED);
          doc.text(doc.splitTextToSize(`Haz dibujado en el plano hasta ${f1(shown)} m${cutWhy ? ` (${cutWhy})` : ''}.`, W), X, y + 3);
          doc.setTextColor(...INK);
          y += 5;
        }
        y = subTitle(doc, 'Rendimiento térmico · Johnson (persona / vehículo)', X, y + 4);
        const j = s.product.thermal.johnson;
        y = kv(doc, [
          ['Detección', `${j.det[0]} m / ${j.det[1]} m`],
          ['Reconocimiento', `${j.rec[0]} m / ${j.rec[1]} m`],
          ['Identificación', `${j.ide[0]} m / ${j.ide[1]} m`],
          ['Zona ciega', `${f1(o.blindM)} m`],
        ], X, y, W, 4.6);
        doc.setFontSize(7.5);
        doc.setTextColor(180, 83, 9);
        doc.text(doc.splitTextToSize('Criterio Johnson del fabricante (aprox. 3 veces la distancia real de alarma). El alcance con analítica se indicará aparte.', W), X, y + 1);
        doc.setTextColor(...INK);
        y += 10;
      } else {
        y = subTitle(doc, 'Rendimiento DORI · EN 62676-4', X, y + 4);
        doc.setFontSize(8.5);
        for (const k of DORI_ORDER) {
          const beyond = o.dori[k] > shown + 0.5;
          doc.setFillColor(DORI_COLOR[k]);
          doc.rect(X, y - 2.6, 3, 3, 'F');
          doc.text(`${DORI_LABEL[k]} (${f1(DORI_PPM[k])} px/m)`, X + 5, y);
          if (beyond) {
            // Recortado: se pone lo dibujado y, en gris, lo que daría la cámara
            doc.setTextColor(150, 150, 150);
            doc.setFontSize(7);
            doc.text(`(cámara: ${f1(o.dori[k])} m)`, X + W - 16, y, { align: 'right' });
            doc.setFontSize(8.5);
            doc.setTextColor(...INK);
          }
          doc.setFont('helvetica', 'bold');
          doc.text(`${f1(clip(o.dori[k]))} m`, X + W, y, { align: 'right' });
          doc.setFont('helvetica', 'normal');
          y += 4.8;
        }
        if (cut) {
          doc.setFontSize(7.5);
          doc.setTextColor(...RED);
          const msg = doc.splitTextToSize(`El haz está dibujado hasta ${f1(shown)} m${cutWhy ? ` (${cutWhy})` : ''}: las distancias de arriba son las del plano; entre paréntesis, el máximo de la cámara.`, W);
          doc.text(msg, X, y);
          y += msg.length * 3.4 + 1;
          doc.setTextColor(...INK);
        }
        y = kv(doc, [['Zona ciega', `${f1(o.blindM)} m`]], X, y, W, 4.8);
        if (s.product.category === 'lpr') y = kv(doc, [['Px de matrícula al objetivo', `${Math.round(platePixels(s.ppm))} px`]], X, y, W, 4.8);
      }
      if (s.analytics) {
        const a = s.analytics;
        y = subTitle(doc, 'Alcance con analítica', X, y + 3);
        y = kv(doc, [
          ['Analítica', a.product ? `${a.product.vendor} ${a.product.product}` : 'Indicada por el usuario'],
          ['Detección de persona', `${f1(a.reachM)} m${a.reachM < a.rangeM - 0.5 ? ` (recortado por inclinación; ${f1(a.rangeM)} m)` : ''}`],
          ...(a.vehicleM ? ([['Detección de vehículo', `${f1(a.vehicleM)} m`]] as [string, string][]) : []),
          ['Origen', a.method === 'modelo' ? `documento oficial de Davantis (${a.model!.key})` : a.method === 'tabla' ? 'tabla del fabricante de la analítica' : a.method === 'manual' ? 'indicado por el usuario' : `calculado (criterio ${Math.round(a.pxRequired ?? 0)} px de persona)`],
        ], X, y, W, 4.6);
      }
      y = subTitle(doc, `Objetivo a ${f1(s.targetDistM)} m`, X, y + 3);
      kv(doc, [
        ['Estado', s.obstructed ? 'Obstruido' : !s.inFov ? 'Fuera de campo' : s.level ? DORI_LABEL[s.level] : 'Sin nivel DORI'],
        ['Densidad', `${Math.round(s.ppm)} px/m`],
      ], X, y, W, 4.8);

      // Pie con la fuente
      doc.setFontSize(7);
      doc.setTextColor(140, 140, 140);
      doc.text(
        `Fuentes: DORI ${SOURCE_LABEL[o.doriSource]} · Ángulo ${SOURCE_LABEL[o.hfovSource]} · Lente ${SOURCE_LABEL[o.lensSource]} · VFOV calculado. Simulación ilustrativa.`,
        10, PAGE_H - 6,
      );
      doc.setTextColor(...INK);
    }

    track('informe_pdf', project.id);
    if (opts.output === 'blob') return doc.output('blob');
    doc.save(`${safeName(project.name)}_informe.pdf`);
    return undefined;
  } finally {
    map.jumpTo({ center: saved.center, zoom: saved.zoom });
    mapRef.refresh?.();
  }
}
