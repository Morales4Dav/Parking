import type { DORI } from '../types';
import { DORI_COLOR, PERSON_HEIGHT_M, tiltText } from './optics';

export interface SideViewInput {
  heightM: number;
  tiltDeg: number;
  vfovDeg: number;
  dori: DORI;
  blindM: number;
  farM: number;
  usesTilt: boolean;
  targetM?: number;
  obstructed?: boolean;
  width?: number;
  height?: number;
}

const f1 = (n: number) => n.toLocaleString('es-ES', { maximumFractionDigits: 1 });

/** Vista lateral (alzado) como SVG. Escala vertical exagerada; los rayos se dibujan por sus puntos de corte con el suelo. */
export function sideViewSvg(i: SideViewInput): string {
  const W = i.width ?? 340;
  const H = i.height ?? 130;
  const padL = 18;
  const padB = 22;
  const reach = Math.min(i.dori.D, i.farM);
  const xMax = Math.max(reach * 1.08, (i.targetM ?? 0) * 1.15, i.blindM * 1.6, 8);
  const yMax = Math.max(i.heightM * 1.5, PERSON_HEIGHT_M * 1.8, 4);
  const sx = (W - padL - 8) / xMax;
  const sy = (H - padB - 10) / yMax;
  const X = (m: number) => padL + m * sx;
  const Y = (m: number) => H - padB - m * sy;
  const rad = (d: number) => (d * Math.PI) / 180;

  const camX = X(0);
  const camY = Y(i.heightM);
  const parts: string[] = [];
  parts.push(`<defs><pattern id="sv-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" stroke="#94a3b8" stroke-width="2"/></pattern></defs>`);
  parts.push(`<rect x="0" y="0" width="${W}" height="${H}" fill="#f8fafc"/>`);
  parts.push(`<line x1="${padL}" y1="${Y(0)}" x2="${W}" y2="${Y(0)}" stroke="#94a3b8" stroke-width="1"/>`);

  // Rayos y volumen visible
  const lower = i.usesTilt ? i.tiltDeg + i.vfovDeg / 2 : 0;
  const upper = i.usesTilt ? i.tiltDeg - i.vfovDeg / 2 : 0;
  const pointAt = (angleDeg: number) => {
    // punto donde el rayo (ángulo bajo la horizontal) corta el suelo o el borde derecho
    if (angleDeg > 0.01) {
      const xg = i.heightM / Math.tan(rad(angleDeg));
      if (xg <= xMax) return [X(xg), Y(0)];
    }
    const y = i.heightM - xMax * Math.tan(rad(angleDeg));
    return [X(xMax), Y(Math.min(y, yMax * 1.5))];
  };
  if (i.usesTilt) {
    const [lx, ly] = pointAt(lower);
    const [ux, uy] = pointAt(upper);
    parts.push(`<polygon points="${camX},${camY} ${lx},${ly} ${ux === X(xMax) ? `${X(xMax)},${Y(0)} ` : ''}${ux},${uy}" fill="#3b82f6" fill-opacity="0.12" stroke="none"/>`);
    parts.push(`<line x1="${camX}" y1="${camY}" x2="${lx}" y2="${ly}" stroke="#1e3a8a" stroke-width="1.2"/>`);
    parts.push(`<line x1="${camX}" y1="${camY}" x2="${ux}" y2="${uy}" stroke="#1e3a8a" stroke-width="1.2"/>`);
    const [cx, cy] = pointAt(i.tiltDeg);
    parts.push(`<line x1="${camX}" y1="${camY}" x2="${cx}" y2="${cy}" stroke="#1e3a8a" stroke-dasharray="3 3" stroke-width="0.8"/>`);
  }

  // Bandas DORI en el suelo
  const band = (a: number, b: number, color: string) => {
    const s = Math.max(a, i.blindM);
    const e = Math.min(b, reach, xMax);
    if (e > s) parts.push(`<rect x="${X(s)}" y="${Y(0)}" width="${(e - s) * sx}" height="5" fill="${color}"/>`);
  };
  band(0, i.dori.I, DORI_COLOR.I);
  band(i.dori.I, i.dori.R, DORI_COLOR.R);
  band(i.dori.R, i.dori.O, DORI_COLOR.O);
  band(i.dori.O, i.dori.D, DORI_COLOR.D);
  if (i.blindM > 0) parts.push(`<rect x="${X(0)}" y="${Y(0)}" width="${Math.min(i.blindM, xMax) * sx}" height="5" fill="url(#sv-hatch)" stroke="#64748b" stroke-width="0.5"/>`);

  // Poste y cámara
  parts.push(`<line x1="${camX}" y1="${Y(0)}" x2="${camX}" y2="${camY}" stroke="#334155" stroke-width="3"/>`);
  parts.push(`<rect x="${camX - 6}" y="${camY - 5}" width="14" height="9" rx="2" fill="#0b1633" transform="rotate(${i.usesTilt ? i.tiltDeg : 0} ${camX} ${camY})"/>`);

  // Persona objetivo
  if (i.targetM != null && i.targetM <= xMax) {
    const px = X(i.targetM);
    const top = Y(PERSON_HEIGHT_M);
    const col = i.obstructed ? '#dc2626' : '#1d4ed8';
    parts.push(`<line x1="${px}" y1="${Y(0)}" x2="${px}" y2="${top + 6}" stroke="${col}" stroke-width="3"/>`);
    parts.push(`<circle cx="${px}" cy="${top + 3}" r="4" fill="${col}"/>`);
  }

  // Textos
  const t = (x: number, y: number, s: string, anchor = 'start', color = '#334155') =>
    parts.push(`<text x="${x}" y="${y}" font-family="Inter, sans-serif" font-size="10" fill="${color}" text-anchor="${anchor}">${s}</text>`);
  t(camX + 6, camY - 8, `h ${f1(i.heightM)} m${i.usesTilt ? ` · ${tiltText(i.tiltDeg, f1)}` : ''}`);
  if (i.blindM > 0) t(X(i.blindM), H - 6, `ciega ${f1(i.blindM)} m`, 'middle', '#64748b');
  if (Number.isFinite(i.farM) && i.farM < i.dori.D) t(Math.min(X(i.farM), W - 4), H - 6, `máx ${f1(i.farM)} m`, 'end', '#b45309');
  else t(W - 4, H - 6, `D ${f1(i.dori.D)} m`, 'end', '#b45309');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${parts.join('')}</svg>`;
}
