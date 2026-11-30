import type { LatLng, PlanOverlay } from '../types';
import { imagePxToLatLng } from './geo';

const MAX_PX = 3000;

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => rej(new Error('No se pudo leer la imagen'));
    img.src = src;
  });
}

function canvasToDataUrl(c: HTMLCanvasElement) {
  return c.toDataURL('image/jpeg', 0.88);
}

async function pdfToImage(file: File) {
  const pdfjs = await import('pdfjs-dist');
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  const page = await doc.getPage(1);
  const base = page.getViewport({ scale: 1 });
  const scale = Math.min(4, MAX_PX / Math.max(base.width, base.height));
  const vp = page.getViewport({ scale });
  const c = document.createElement('canvas');
  c.width = Math.round(vp.width);
  c.height = Math.round(vp.height);
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  await page.render({ canvasContext: ctx, viewport: vp }).promise;
  return { url: canvasToDataUrl(c), w: c.width, h: c.height, pages: doc.numPages };
}

async function rasterToImage(file: File) {
  const src = URL.createObjectURL(file);
  try {
    const img = await loadImage(src);
    const k = Math.min(1, MAX_PX / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * k);
    c.height = Math.round(img.naturalHeight * k);
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return { url: canvasToDataUrl(c), w: c.width, h: c.height, pages: 1 };
  } finally {
    URL.revokeObjectURL(src);
  }
}

/** Convierte PNG/JPG/PDF (1.ª página) en un plano centrado en `center`, ~120 m de ancho, sin calibrar. */
export async function fileToOverlay(file: File, center: LatLng): Promise<Omit<PlanOverlay, 'id'> & { pages: number }> {
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  if (!isPdf && !/^image\/(png|jpe?g|webp)$/.test(file.type)) throw new Error('Formato no soportado: usa PNG, JPG o PDF (DWG/DXF en fase 2)');
  const img = isPdf ? await pdfToImage(file) : await rasterToImage(file);
  const mpp = 120 / img.w;
  const anchor = imagePxToLatLng({ anchor: center, rotationDeg: 0, metersPerPixel: mpp }, [-img.w / 2, -img.h / 2]);
  return {
    fileName: file.name,
    imageUrl: img.url,
    imageW: img.w,
    imageH: img.h,
    anchor,
    rotationDeg: 0,
    metersPerPixel: mpp,
    opacity: 0.75,
    locked: false,
    pages: img.pages,
  };
}
