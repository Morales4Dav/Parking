/**
 * Sistemas de alimentación autónoma (panel solar + batería) de la web pública de Visiotech:
 * Accesorios IT y seguridad › Alimentación › Smartbox y soluciones autónomas (tipo «Sistema de
 * alimentación autónoma»). Solo datos técnicos de la ficha web; sin precios.
 * Fuera: SF-MPPTBATT-4PIN-AC-POWERSUPPLY-TF/ZF (es un cargador AC, no un sistema autónomo).
 */
export interface SolarKit {
  id: string;
  brand: string;
  /** Potencia total de panel (W). */
  panelW: number;
  /** Capacidad nominal de la batería (Wh). */
  batteryWh: number;
  /** Capacidad útil (Wh): la de la ficha si la da; si no, el 90 % (LiFePO4). */
  usableWh: number;
  /** Tensiones de salida en continua. */
  outV: number[];
  /** Potencia máxima de salida (W) a 12 V. */
  maxOutW: number;
  /** Potencia máxima a 24 V, si es distinta. */
  maxOut24W?: number;
  /** Consumo propio del controlador (W), si la ficha lo da. */
  selfW?: number;
  note?: string;
}

const BASE = 'https://www.visiotechsecurity.com/es/productos/accesorios-it-y-seguridad/alimentacion/smartbox-y-soluciones-autonomas/';
export const solarUrl = (id: string) => `${BASE}${id.toLowerCase()}-detail`;

const K = (id: string, brand: string, panelW: number, batteryWh: number, outV: number[], maxOutW: number, extra: Partial<SolarKit> = {}): SolarKit => ({
  id, brand, panelW, batteryWh, usableWh: extra.usableWh ?? Math.round(batteryWh * 0.9), outV, maxOutW, ...extra,
});

export const SOLAR_KITS: SolarKit[] = [
  K('UV-SLR-B160P60', 'Uniview', 60, 160, [12], 24, { selfW: 0.84 }),
  K('SF-SOLARKIT-BATT-256WH', 'Safire', 60, 256, [12], 40),
  K('SF-SOLARKIT-AC-BATT-256WH', 'Safire', 80, 256, [12], 40, { note: 'También carga desde 220 V AC' }),
  K('UV-SLR-B320P60', 'Uniview', 60, 320, [12], 24, { selfW: 0.84 }),
  K('SF-SOLARKIT-DC-384WH-12V-CLOUD', 'Safire', 60, 384, [12], 120, { usableWh: 346, note: 'Gestión remota (Cloud)' }),
  K('SF-SOLARKIT-BATT-512WH', 'Safire', 100, 512, [12], 40),
  K('SF-SOLARKIT-AC-BATT-512WH', 'Safire', 80, 512, [12], 40, { note: 'También carga desde 220 V AC' }),
  K('SF-SOLARKIT-DC-512WH-12V-CLOUD', 'Safire', 80, 512, [12], 120, { usableWh: 461, note: 'Gestión remota (Cloud)' }),
  K('TO-TDM100W50A', '', 100, 665.6, [12], 96),
  K('SF-SOLARKIT-DC-768WH-12V-CLOUD', 'Safire', 120, 768, [12], 120, { usableWh: 691, note: 'Gestión remota (Cloud)' }),
  K('SF-SOLARKIT-BATT-1280WH', 'Safire', 200, 1280, [12, 24], 80),
  K('SF-SOLARKIT-DC-1280WH-12V-CLOUD', 'Safire', 200, 1280, [12], 120, { note: 'Gestión remota (Cloud)' }),
  K('SF-SOLARKIT-BATT-1920WH-24V', 'Safire', 300, 1920, [12, 24], 80, { maxOut24W: 48 }),
  K('SF-SOLARKIT-BATT-2560WH-24V', 'Safire', 400, 2560, [12, 24], 80, { maxOut24W: 48 }),
  K('UV-SLR-B2560P400-H-IN', 'Uniview', 400, 2560, [12], 144, { selfW: 0.84 }),
].sort((a, b) => a.usableWh - b.usableWh || a.panelW - b.panelW);

export const solarKit = (id?: string) => SOLAR_KITS.find((k) => k.id === id);
