import type { CameraProduct } from '../types';

type Form = CameraProduct['form'];

/** Trazos (24×24) de cada tipo de cámara. */
const PATHS: Record<Form, string> = {
  // Bullet: cuerpo alargado con visera, lente al frente y soporte
  bullet: '<path d="M3 8.5h11.5l3.5 2v3l-3.5 2H3z"/><path d="M2.5 8.5h13"/><circle cx="16.3" cy="12" r="1.3"/><path d="M8 15.5v3.5H4.5"/>',
  // Domo: media esfera sobre base de techo
  domo: '<path d="M3 9h18"/><path d="M5 9v1.5a7 7 0 0 0 14 0V9"/><circle cx="12" cy="13.5" r="2.2"/>',
  // Turret: esfera (globo ocular) sobre base
  turret: '<path d="M5 4.5h14v3H5z"/><circle cx="12" cy="14" r="6"/><circle cx="12" cy="15" r="2.3"/>',
  // PTZ: colgante con cúpula y flechas de giro
  ptz: '<path d="M10 2.5h4v3h-4z"/><path d="M12 5.5v1.5"/><path d="M6 7h12"/><path d="M7 7v1a5 5 0 0 0 10 0V7"/><circle cx="12" cy="10" r="1.6"/><path d="M3.5 17.5c2 2 5 3 8.5 3s6.5-1 8.5-3"/><path d="M18.3 19.6l2.2-2.1-2.8-.6"/>',
  // Fisheye: disco plano con lente central
  fisheye: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3.2"/><path d="M12 3.5v2M12 18.5v2M3.5 12h2M18.5 12h2"/>',
  // Otra (box, cubo, multisensor…)
  otra: '<rect x="4" y="6" width="13" height="10" rx="1.5"/><path d="M17 9.5l3.5-2v9L17 14.5"/><circle cx="10.5" cy="11" r="2.3"/>',
};

export const FORM_NAME: Record<Form, string> = { bullet: 'Bullet', domo: 'Domo', turret: 'Turret', ptz: 'PTZ', fisheye: 'Fisheye', otra: 'Otra' };

/** SVG como texto (para marcadores HTML del mapa). */
export function cameraIconSvg(form: Form, size = 18, color = 'currentColor', stroke = 1.8) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round" aria-label="${FORM_NAME[form]}">${PATHS[form] ?? PATHS.otra}</svg>`;
}

export default function CameraIcon({ form, size = 20, className, title }: { form: Form; size?: number; className?: string; title?: string }) {
  return (
    <span
      className={className}
      title={title ?? FORM_NAME[form]}
      style={{ display: 'inline-flex', lineHeight: 0 }}
      dangerouslySetInnerHTML={{ __html: cameraIconSvg(form, size) }}
    />
  );
}
