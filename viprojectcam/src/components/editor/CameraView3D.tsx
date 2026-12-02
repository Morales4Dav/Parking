import { useEffect, useRef, useState } from 'react';
import type { Floor, LatLng, Project } from '../../types';
import type { CameraState } from '../../lib/scene';
import { columnCorners, fmtM, fromLocal, toLocal } from '../../lib/geo';
import { DORI_COLOR, DORI_LABEL, DORI_ORDER, PERSON_HEIGHT_M } from '../../lib/optics';
import { elevationAt } from '../../lib/terrain';

/**
 * Vista simulada desde la cámara: misma posición, altura, orientación, inclinación y ángulos. El suelo es la
 * imagen de satélite (o el plano del cliente) proyectada con el relieve; los muros se levantan con su altura.
 * No es una foto: sirve para ver el encuadre, el cielo y la zona ciega antes de ir a la obra.
 */

const rad = (d: number) => (d * Math.PI) / 180;
const SAT = (z: number, x: number, y: number) => `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
const STREET = (z: number, x: number, y: number) => `https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/${z}/${y}/${x}`;

const images = new Map<string, HTMLImageElement>();
function img(url: string, onLoad: () => void) {
  let im = images.get(url);
  if (!im) {
    im = new Image();
    im.src = url;
    images.set(url, im);
  }
  if (!im.complete) im.addEventListener('load', onLoad, { once: true });
  return im;
}

type V3 = [number, number, number];

interface Props {
  cs: CameraState;
  floor: Floor;
  project: Project;
  width: number;
}

export default function CameraView3D({ cs, floor, project, width }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [tick, setTick] = useState(0);
  const o = cs.optics;
  const isThermal = o.isThermal;
  const aspect = Math.tan(rad(o.vfovDeg / 2)) / Math.tan(rad(Math.min(o.hfovDeg, 170) / 2));
  const W = width;
  const H = Math.round(Math.max(120, Math.min(width * 1.2, width * aspect)));

  useEffect(() => {
    let raf = 0;
    raf = requestAnimationFrame(() => {
      const c = ref.current;
      if (!c) return;
      draw(c, cs, floor, project, W, H, () => setTick((t) => t + 1));
    });
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cs, floor, project.baseLayer, project.terrain, W, H, tick]);

  return (
    <div className="relative">
      <canvas
        ref={ref}
        width={W * 2}
        height={H * 2}
        style={{ width: W, height: H, filter: isThermal ? 'grayscale(1) contrast(1.15) brightness(0.8)' : undefined }}
        className="rounded-lg border bg-slate-200"
        aria-label="Vista simulada desde la cámara"
      />
      <div className="pointer-events-none absolute left-1.5 top-1.5 rounded bg-black/55 px-1.5 py-0.5 text-[10px] font-semibold text-white">
        Vista simulada · {Math.round(o.hfovDeg)}° × {Math.round(o.vfovDeg)}°{isThermal ? ' · térmica' : ''}
      </div>
    </div>
  );
}

function draw(c: HTMLCanvasElement, cs: CameraState, floor: Floor, project: Project, W: number, H: number, redraw: () => void) {
  const ctx = c.getContext('2d')!;
  ctx.setTransform(2, 0, 0, 2, 0, 0);
  const { cam, optics: o } = cs;
  const origin = cam.position;
  const useTerrain = project.base === 'mapa' && project.terrain !== false;
  const g0 = useTerrain ? elevationAt(origin) : null;
  const ground = (x: number, y: number) => {
    if (g0 == null) return 0;
    const e = elevationAt(fromLocal(origin, x, y));
    return e == null ? 0 : e - g0;
  };

  // Cámara: rumbo b (desde el norte), inclinación t hacia abajo
  const b = rad(cam.bearingDeg);
  const t = rad(o.usesTilt ? o.tiltDeg : 0);
  const f: V3 = [Math.sin(b) * Math.cos(t), Math.cos(b) * Math.cos(t), -Math.sin(t)];
  const r: V3 = [Math.cos(b), -Math.sin(b), 0];
  const u: V3 = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const C: V3 = [0, 0, cam.heightM];
  const fx = W / 2 / Math.tan(rad(Math.min(o.hfovDeg, 170) / 2));
  const fy = H / 2 / Math.tan(rad(o.vfovDeg / 2));
  const camSpace = (p: V3): V3 => {
    const v: V3 = [p[0] - C[0], p[1] - C[1], p[2] - C[2]];
    return [v[0] * r[0] + v[1] * r[1] + v[2] * r[2], v[0] * u[0] + v[1] * u[1] + v[2] * u[2], v[0] * f[0] + v[1] * f[1] + v[2] * f[2]];
  };
  const NEAR = 0.15;
  const proj = (q: V3): [number, number] => [W / 2 + (fx * q[0]) / q[2], H / 2 - (fy * q[1]) / q[2]];
  const P = (p: V3) => {
    const q = camSpace(p);
    return q[2] < NEAR ? null : proj(q);
  };

  // Cielo y suelo lejano
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#7fb2e5');
  sky.addColorStop(1, '#dbeafe');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);
  const hz = camSpace([Math.sin(b) * 1e6, Math.cos(b) * 1e6, cam.heightM]);
  const horizonY = hz[2] > 0 ? H / 2 - (fy * hz[1]) / hz[2] : -1;
  ctx.fillStyle = '#9aa28c';
  ctx.fillRect(0, Math.max(0, horizonY), W, H);

  // Textura del suelo en metros locales alrededor de la cámara
  const reach = Math.min(Number.isFinite(o.farM) ? o.farM * 1.05 : o.dori.D * 1.3, Math.max(o.dori.D * 1.3, 40));
  const R = Math.max(25, Math.min(reach, 1500));
  const TEX = 2048;
  const s = TEX / (2 * R);
  const tex = document.createElement('canvas');
  tex.width = tex.height = TEX;
  const tc = tex.getContext('2d')!;
  tc.fillStyle = project.baseLayer === 'satelite' ? '#7c8570' : '#eef0ea';
  tc.fillRect(0, 0, TEX, TEX);
  const texXY = (x: number, y: number): [number, number] => [(x + R) * s, (R - y) * s];

  if (project.base === 'mapa' && (project.baseLayer === 'satelite' || project.baseLayer === 'mapa')) {
    const latR = (origin.lat * Math.PI) / 180;
    const want = 1 / s; // m/px de la textura
    const z = Math.max(3, Math.min(19, Math.round(Math.log2((156543.03 * Math.cos(latR)) / want))));
    const n = 2 ** z;
    const tile = (p: LatLng) => ({
      x: ((p.lng + 180) / 360) * n,
      y: ((1 - Math.log(Math.tan(rad(p.lat)) + 1 / Math.cos(rad(p.lat))) / Math.PI) / 2) * n,
    });
    const tl = tile(fromLocal(origin, -R, R));
    const br = tile(fromLocal(origin, R, -R));
    const lngOf = (x: number) => (x / n) * 360 - 180;
    const latOf = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI;
    let count = 0;
    for (let x = Math.floor(tl.x); x <= Math.floor(br.x) && count < 120; x++) {
      for (let y = Math.floor(tl.y); y <= Math.floor(br.y) && count < 120; y++, count++) {
        const url = (project.baseLayer === 'satelite' ? SAT : STREET)(z, x, y);
        const im = img(url, redraw);
        if (!im.complete || !im.naturalWidth) continue;
        const a = toLocal(origin, { lat: latOf(y), lng: lngOf(x) });
        const d = toLocal(origin, { lat: latOf(y + 1), lng: lngOf(x + 1) });
        const [ax, ay] = texXY(a.x, a.y);
        const [dx, dy] = texXY(d.x, d.y);
        try {
          tc.drawImage(im, ax, ay, dx - ax + 0.5, dy - ay + 0.5);
        } catch {
          /* imagen no disponible */
        }
      }
    }
  }
  // Planos del cliente
  for (const ov of floor.overlays) {
    const im = img(ov.imageUrl, redraw);
    if (!im.complete || !im.naturalWidth) continue;
    const a = toLocal(origin, ov.anchor);
    const m = ov.metersPerPixel * s;
    const rr = rad(ov.rotationDeg);
    tc.save();
    tc.globalAlpha = Math.max(0.6, ov.opacity);
    tc.setTransform(m * Math.cos(rr), m * Math.sin(rr), -m * Math.sin(rr), m * Math.cos(rr), (a.x + R) * s, (R - a.y) * s);
    tc.drawImage(im, 0, 0);
    tc.restore();
  }
  if (project.baseLayer === 'blanco' || project.base === 'plano') {
    tc.strokeStyle = 'rgba(100,116,139,0.35)';
    tc.lineWidth = 1;
    for (let m = -Math.floor(R / 5) * 5; m <= R; m += 5) {
      const [px] = texXY(m, 0);
      const [, py] = texXY(0, m);
      tc.beginPath(); tc.moveTo(px, 0); tc.lineTo(px, TEX); tc.stroke();
      tc.beginPath(); tc.moveTo(0, py); tc.lineTo(TEX, py); tc.stroke();
    }
  }

  // Malla del suelo en coordenadas polares desde la cámara, de lejos a cerca (pintor)
  const span = Math.min(178, o.hfovDeg * 1.25 + 10);
  const NA = 22;
  const ND = 34;
  const d0 = 0.3;
  const dist = (k: number) => d0 * Math.pow(R / d0, k / ND);
  const grid: (V3 | null)[][] = [];
  for (let k = 0; k <= ND; k++) {
    const row: (V3 | null)[] = [];
    for (let j = 0; j <= NA; j++) {
      const a = b + rad(-span / 2 + (span * j) / NA);
      const d = dist(k);
      const x = d * Math.sin(a);
      const y = d * Math.cos(a);
      row.push([x, y, ground(x, y)]);
    }
    grid.push(row);
  }
  const tri = (p: V3[]) => {
    const q = p.map(camSpace);
    if (q.some((v) => v[2] < NEAR)) return;
    const s2 = q.map(proj);
    const t2 = p.map((v) => texXY(v[0], v[1]));
    texturedTriangle(ctx, tex, s2, t2);
  };
  for (let k = ND - 1; k >= 0; k--) {
    for (let j = 0; j < NA; j++) {
      const a = grid[k][j]!, bb = grid[k][j + 1]!, cc = grid[k + 1][j + 1]!, dd = grid[k + 1][j]!;
      tri([a, bb, cc]);
      tri([a, cc, dd]);
    }
  }

  // Distancias DORI en el suelo
  ctx.lineWidth = 2;
  ctx.font = 'bold 10px system-ui, sans-serif';
  for (const key of DORI_ORDER) {
    const dk = o.dori[key];
    if (dk > R || dk < 0.5) continue;
    ctx.strokeStyle = DORI_COLOR[key];
    ctx.beginPath();
    let started = false;
    let label: [number, number] | null = null;
    for (let j = 0; j <= 60; j++) {
      const a = b + rad(-span / 2 + (span * j) / 60);
      const x = dk * Math.sin(a);
      const y = dk * Math.cos(a);
      const p = P([x, y, ground(x, y) + 0.02]);
      if (!p) { started = false; continue; }
      if (started) ctx.lineTo(p[0], p[1]);
      else ctx.moveTo(p[0], p[1]);
      started = true;
      if (j === 30) label = p;
    }
    ctx.stroke();
    if (label && label[1] > 0 && label[1] < H) {
      const txt = `${DORI_LABEL[key]} ${fmtM(dk, 0)}`;
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      const w = ctx.measureText(txt).width + 6;
      ctx.fillRect(label[0] - w / 2, label[1] - 14, w, 13);
      ctx.fillStyle = '#fff';
      ctx.fillText(txt, label[0] - w / 2 + 3, label[1] - 4);
    }
  }

  // Muros (de lejos a cerca)
  // Las columnas se levantan como cuatro caras
  const faces = floor.walls.flatMap((w) => {
    if (w.kind !== 'columna') return [w];
    const c = columnCorners(w);
    return c.map((p, i) => ({ ...w, id: `${w.id}#${i}`, a: p, b: c[(i + 1) % 4] }));
  });
  const walls = faces
    .map((w) => {
      const a = toLocal(origin, w.a);
      const e = toLocal(origin, w.b);
      return { w, a, e, d: Math.hypot((a.x + e.x) / 2, (a.y + e.y) / 2) };
    })
    .sort((x, y) => y.d - x.d);
  for (const { w, a, e } of walls) {
    const ga = ground(a.x, a.y);
    const ge = ground(e.x, e.y);
    let A = camSpace([a.x, a.y, ga]);
    let B = camSpace([e.x, e.y, ge]);
    let At = camSpace([a.x, a.y, ga + w.heightM]);
    let Bt = camSpace([e.x, e.y, ge + w.heightM]);
    if (A[2] < NEAR && B[2] < NEAR) continue;
    const clip = (p: V3, q: V3): V3 => {
      const k = (NEAR - p[2]) / (q[2] - p[2]);
      return [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, NEAR];
    };
    if (A[2] < NEAR) { A = clip(A, B); At = clip(At, Bt); }
    if (B[2] < NEAR) { B = clip(B, A); Bt = clip(Bt, At); }
    const pts = [A, B, Bt, At].map(proj);
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    ctx.closePath();
    ctx.fillStyle = w.kind === 'valla' ? 'rgba(120,113,108,0.55)' : '#a8a29e';
    ctx.fill();
    ctx.strokeStyle = '#57534e';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // Persona objetivo
  const tp = toLocal(origin, cs.targetPos);
  const tg = ground(tp.x, tp.y);
  const foot = P([tp.x, tp.y, tg]);
  const head = P([tp.x, tp.y, tg + PERSON_HEIGHT_M]);
  if (foot && head && cs.inFov) {
    const h = foot[1] - head[1];
    if (h > 1) {
      const wdt = h * 0.28;
      ctx.fillStyle = cs.product.category === 'termica' ? '#fff' : '#1d4ed8';
      ctx.beginPath();
      ctx.arc(head[0], head[1] + h * 0.09, h * 0.09, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(head[0] - wdt / 2, head[1] + h * 0.2, wdt, h * 0.45);
      ctx.fillRect(head[0] - wdt / 2, head[1] + h * 0.62, wdt * 0.42, h * 0.38);
      ctx.fillRect(head[0] + wdt * 0.08, head[1] + h * 0.62, wdt * 0.42, h * 0.38);
      ctx.font = 'bold 10px system-ui, sans-serif';
      const txt = `${fmtM(cs.targetDistM)}`;
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(head[0] + wdt, head[1], ctx.measureText(txt).width + 6, 13);
      ctx.fillStyle = '#fff';
      ctx.fillText(txt, head[0] + wdt + 3, head[1] + 10);
    }
  }

  // Zona ciega: aviso en la parte de abajo si no se ve el pie del poste
  if (o.usesTilt && o.blindM > 0.3) {
    ctx.fillStyle = 'rgba(15,23,42,0.6)';
    ctx.fillRect(0, H - 15, W, 15);
    ctx.fillStyle = '#fff';
    ctx.font = '10px system-ui, sans-serif';
    ctx.fillText(`Borde inferior: el suelo empieza a ${fmtM(o.blindM)} del poste`, 6, H - 4);
  }
}

/** Dibuja un triángulo de la textura deformado a pantalla (mapeo afín por triángulo). */
function texturedTriangle(ctx: CanvasRenderingContext2D, tex: HTMLCanvasElement, s: [number, number][], t: [number, number][]) {
  const [[x0, y0], [x1, y1], [x2, y2]] = s;
  const [[u0, v0], [u1, v1], [u2, v2]] = t;
  // Afín textura → pantalla (regla de Cramer): x = a·u + c·v + e ; y = b·u + d·v + f
  const det = u0 * (v1 - v2) - v0 * (u1 - u2) + (u1 * v2 - u2 * v1);
  if (Math.abs(det) < 1e-9) return;
  const solve = (p0: number, p1: number, p2: number) => [
    (p0 * (v1 - v2) - v0 * (p1 - p2) + (p1 * v2 - p2 * v1)) / det,
    (u0 * (p1 - p2) - p0 * (u1 - u2) + (u1 * p2 - u2 * p1)) / det,
    (u0 * (v1 * p2 - v2 * p1) - v0 * (u1 * p2 - u2 * p1) + p0 * (u1 * v2 - u2 * v1)) / det,
  ];
  const [a, c2, e2] = solve(x0, x1, x2);
  const [b2, d2, f2] = solve(y0, y1, y2);
  // Triángulo un poco agrandado para que no se vean las juntas
  const cx = (x0 + x1 + x2) / 3;
  const cy = (y0 + y1 + y2) / 3;
  const grow = (x: number, y: number): [number, number] => {
    const dx = x - cx;
    const dy = y - cy;
    const l = Math.hypot(dx, dy) || 1;
    return [x + (dx / l) * 0.6, y + (dy / l) * 0.6];
  };
  const g = [grow(x0, y0), grow(x1, y1), grow(x2, y2)];
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(g[0][0], g[0][1]);
  ctx.lineTo(g[1][0], g[1][1]);
  ctx.lineTo(g[2][0], g[2][1]);
  ctx.closePath();
  ctx.clip();
  ctx.transform(a, b2, c2, d2, e2, f2);
  ctx.drawImage(tex, 0, 0);
  ctx.restore();
}
