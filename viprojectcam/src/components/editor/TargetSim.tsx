import { useEffect, useRef } from 'react';
import { PERSON_HEIGHT_M, PLATE_WIDTH_M } from '../../lib/optics';

/**
 * Simulación del objetivo con los PÍXELES REALES que caen sobre él: se dibuja la persona o la matrícula
 * a la resolución que tendría en la imagen (px/m × tamaño real) y se amplía sin suavizar. Así una
 * matrícula de 50 px de ancho se ve como en una grabación: en bloques.
 */
const PLATE_H_M = 0.11;
/** Factor de Kell: el detalle útil de una cámara es ~70 % de sus píxeles (óptica, filtro, compresión). */
const KELL = 0.7;
const TILE_W = 150;
const TILE_H = 110;

type Draw = (g: CanvasRenderingContext2D, w: number, h: number, night: boolean) => void;

/** Persona (cuerpo entero) en un lienzo de w×h. */
const drawPerson: Draw = (g, w, h, night) => {
  g.fillStyle = night ? '#4b5563' : '#cbd5c0';
  g.fillRect(0, 0, w, h);
  g.fillStyle = night ? '#374151' : '#9ca3af';
  g.fillRect(0, h * 0.9, w, h * 0.1);
  const cx = w / 2;
  // piernas
  g.fillStyle = '#1f2937';
  g.fillRect(cx - w * 0.16, h * 0.55, w * 0.12, h * 0.38);
  g.fillRect(cx + w * 0.04, h * 0.55, w * 0.12, h * 0.38);
  // torso
  g.fillStyle = night ? '#9ca3af' : '#1e3a8a';
  g.fillRect(cx - w * 0.22, h * 0.2, w * 0.44, h * 0.38);
  // cabeza y cara
  g.fillStyle = night ? '#e5e7eb' : '#e0b48f';
  g.beginPath();
  g.ellipse(cx, h * 0.12, w * 0.12, h * 0.075, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = night ? '#6b7280' : '#3f2a1d';
  g.fillRect(cx - w * 0.12, h * 0.045, w * 0.24, h * 0.03); // pelo
  g.fillStyle = '#111827';
  g.fillRect(cx - w * 0.06, h * 0.11, Math.max(1, w * 0.025), Math.max(1, h * 0.012)); // ojos
  g.fillRect(cx + w * 0.035, h * 0.11, Math.max(1, w * 0.025), Math.max(1, h * 0.012));
  g.fillRect(cx - w * 0.04, h * 0.16, w * 0.08, Math.max(1, h * 0.008)); // boca
};

/** Matrícula europea 1919 VCF en un lienzo de w×h (solo la placa). */
const drawPlate: Draw = (g, w, h, night) => {
  g.fillStyle = night ? '#ffffff' : '#f8fafc';
  g.fillRect(0, 0, w, h);
  g.fillStyle = night ? '#9ca3af' : '#1d4ed8';
  g.fillRect(0, 0, w * 0.1, h);
  g.fillStyle = '#0f172a';
  g.font = `bold ${Math.max(1, h * 0.78)}px "DejaVu Sans Mono", Menlo, Consolas, monospace`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('1919 VCF', w * 0.55, h * 0.55, w * 0.86);
  g.strokeStyle = '#0f172a';
  g.lineWidth = Math.max(0.5, h * 0.04);
  g.strokeRect(0, 0, w, h);
};

function Tile({ label, ppm, kind, night, dark, inIr, obstructed, outOfView }: {
  label: string; ppm: number; kind: 'persona' | 'matricula'; night: boolean; dark: boolean; inIr: boolean; obstructed: boolean; outOfView: string | false;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const dpr = 2;
    c.width = TILE_W * dpr;
    c.height = TILE_H * dpr;
    const g = c.getContext('2d')!;
    g.fillStyle = dark ? '#111827' : kind === 'matricula' ? '#475569' : '#cbd5c0';
    g.fillRect(0, 0, c.width, c.height);
    // tamaño del objetivo en la pantalla (fijo) y en la imagen de la cámara (px reales)
    const isPlate = kind === 'matricula';
    const boxW = isPlate ? c.width * 0.84 : c.height * 0.45;
    const boxH = isPlate ? boxW * (PLATE_H_M / PLATE_WIDTH_M) : c.height * 0.9;
    const realW = Math.max(2, Math.round(ppm * KELL * (isPlate ? PLATE_WIDTH_M : PERSON_HEIGHT_M * 0.5)));
    const realH = Math.max(2, Math.round(ppm * KELL * (isPlate ? PLATE_H_M : PERSON_HEIGHT_M)));
    // si la cámara da más detalle que la pantalla, se dibuja a la resolución de la pantalla
    const w = Math.min(realW, Math.round(boxW));
    const h = Math.min(realH, Math.round(boxH));
    const small = document.createElement('canvas');
    small.width = w;
    small.height = h;
    (isPlate ? drawPlate : drawPerson)(small.getContext('2d')!, w, h, night);
    g.imageSmoothingEnabled = false;
    g.drawImage(small, (c.width - boxW) / 2, (c.height - boxH) / 2, boxW, boxH);
  }, [ppm, kind, night, dark]);
  const filter = `${night ? `grayscale(1) brightness(${inIr ? 1 : 0.12}) contrast(${kind === 'matricula' ? 1.5 : 1.1}) ` : ''}blur(0.4px)`;
  const px = Math.round(ppm * (kind === 'matricula' ? PLATE_WIDTH_M : PERSON_HEIGHT_M));
  return (
    <div className={`relative overflow-hidden rounded-lg ${dark ? 'bg-slate-900' : 'bg-slate-200'}`} style={{ height: TILE_H }}>
      <canvas ref={ref} style={{ width: '100%', height: '100%', filter, imageRendering: 'pixelated' }} />
      <span className="absolute bottom-1 left-1 rounded bg-navy/90 px-1.5 text-[10px] font-semibold text-white">{label}</span>
      <span className="absolute right-1 top-1 rounded bg-white/85 px-1 text-[10px] font-semibold text-slate-700" title={kind === 'matricula' ? 'Píxeles sobre el ancho de la matrícula' : 'Píxeles sobre la altura de la persona'}>
        {px} px
      </span>
      {(obstructed || outOfView) && (
        <div className="absolute inset-0 grid place-items-center bg-slate-900/70 text-xs font-bold text-white">{obstructed ? 'Obstruido' : outOfView}</div>
      )}
    </div>
  );
}

export default function TargetSim({ ppm, inIr, obstructed, outOfView }: { ppm: number; inIr: boolean; obstructed: boolean; outOfView: string | false }) {
  const common = { ppm, inIr, obstructed, outOfView };
  return (
    <div className="grid grid-cols-2 gap-2">
      <Tile label="Persona · día" kind="persona" night={false} dark={false} {...common} />
      <Tile label="Persona · noche IR" kind="persona" night dark {...common} />
      <Tile label="Matrícula · día" kind="matricula" night={false} dark={false} {...common} />
      <Tile label="Matrícula · noche IR" kind="matricula" night dark {...common} />
    </div>
  );
}
