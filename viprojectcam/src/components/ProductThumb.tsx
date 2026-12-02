import { useState } from 'react';
import type { CameraProduct } from '../types';
import { SERVER_MODE } from '../api';
import CameraIcon from './CameraIcon';

/** URL de la foto del producto: en el servidor, la copia local; en el HTML, la original (si hay internet). */
export const thumbUrl = (p: Pick<CameraProduct, 'thumb' | 'thumbSrc'>) =>
  SERVER_MODE ? (p.thumb ? `/thumbs/${encodeURIComponent(p.thumb)}` : null) : p.thumbSrc ?? null;

/** Foto del producto en un cuadro gris; si no hay foto (o no carga), el icono de su forma. */
export default function ProductThumb({ p, size, className = '' }: { p: CameraProduct; size: number; className?: string }) {
  const url = thumbUrl(p);
  const [failed, setFailed] = useState(false);
  return (
    <span className={`grid shrink-0 place-items-center overflow-hidden rounded-md bg-[#f1f1f1] text-vt-ink ${className}`} style={{ width: size, height: size }}>
      {url && !failed ? (
        <img src={url} alt="" loading="lazy" className="h-full w-full object-contain p-0.5" onError={() => setFailed(true)} />
      ) : (
        <CameraIcon form={p.form} size={Math.round(size * 0.55)} />
      )}
    </span>
  );
}
