import type { Map as MlMap } from 'maplibre-gl';

/** Acceso global a la instancia del mapa del editor (centrar, capturar…). */
export const mapRef: { current: MlMap | null; refresh?: () => void } = { current: null };

export function waitIdle(map: MlMap, timeoutMs = 8000) {
  return new Promise<void>((resolve) => {
    let done = false;
    const finish = () => { if (!done) { done = true; resolve(); } };
    map.once('idle', finish);
    setTimeout(finish, timeoutMs);
    map.triggerRepaint();
  });
}
