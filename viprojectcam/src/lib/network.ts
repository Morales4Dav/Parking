import type { Floor, LatLng, LinkMedium, NetLink, NetNode, PlacedCamera, Project } from '../types';
import { netProduct, type RadioSpec } from '../data/network';
import { productFor } from '../data/catalog';
import { bearingDeg, angleDiff, dest, distM, sectorRing, segmentCrossesWall, toLocal, toPos } from './geo';
import { elevationAt } from './terrain';
import { channelMbps, projectCodec } from './recording';
import { terrainOn } from './scene';

/** Holgura por defecto del recorrido real del cable sobre la recta. */
export const DEFAULT_SLACK = 20;
/** Alcance práctico de un radioenlace respecto al de la ficha («condiciones ideales»). */
export const RADIO_PRACTICAL = 0.7;
/** Límite de un canal Ethernet de cobre (90 m de cable fijo + 10 m de latiguillos). */
export const UTP_MAX_M = 100;
export const UTP_WARN_M = 90;

export interface Endpoint {
  id: string;
  label: string;
  position: LatLng;
  heightM: number;
  cam?: PlacedCamera;
  node?: NetNode;
}

export function endpoint(floor: Floor, id: string): Endpoint | undefined {
  const n = floor.nodes?.find((x) => x.id === id);
  if (n) return { id, label: n.label, position: n.position, heightM: n.heightM, node: n };
  const c = floor.devices.find((x) => x.id === id);
  if (c) return { id, label: c.label, position: c.position, heightM: c.heightM, cam: c };
  return undefined;
}

/** Radio efectiva de un nodo (con la antena externa si la lleva). */
export function radioOf(node: NetNode): (RadioSpec & { practicalM: number }) | null {
  const p = netProduct(node.productId);
  if (node.kind !== 'radio') return null;
  // Genérico: 5 GHz, 1 km, 30°
  const r: RadioSpec = p?.radio ?? { ghz: 5.5, maxM: 1000, beamDeg: 30, phyMbps: 867, portMbps: 1000, mode: 'ptmp', maxCpe: 16 };
  const ant = r.needsAntenna ? netProduct(node.antennaId)?.antenna : undefined;
  const spec = ant ? { ...r, beamDeg: ant.beamDeg, gainDbi: ant.gainDbi, maxM: Math.min(r.maxM, ant.maxM) } : r;
  return { ...spec, practicalM: spec.maxM * RADIO_PRACTICAL };
}

/** Caudal real útil de una radio (Mbps): ~40 % del nominal en 5 GHz, ~33 % en 2,4 GHz, sin pasar del puerto. */
export const radioRealMbps = (r: RadioSpec) => Math.min(r.phyMbps * (r.ghz < 3 ? 0.33 : 0.4), r.portMbps * 0.9);

/** Radio de la 1.ª zona de Fresnel (m) en un punto a d1 y d2 metros de los extremos. */
export const fresnelM = (d1: number, d2: number, ghz: number) => 17.32 * Math.sqrt(((d1 / 1000) * (d2 / 1000)) / (ghz * ((d1 + d2) / 1000)));
/** Abombamiento de la Tierra (m) con k = 4/3. */
export const earthBulgeM = (d1: number, d2: number) => (d1 * d2) / (2 * 8.5e6);

export const cameraMbps = (cam: PlacedCamera, project: Project) => {
  const p = productFor(cam);
  if (!p) return 0;
  const codec = projectCodec(project);
  return channelMbps(p, codec) * (1 + (p.channels?.length ?? 0));
};

/** Rumbo de una radio: el manual o, si no, hacia su primera pareja de radio. */
export function radioBearing(floor: Floor, node: NetNode): number | undefined {
  if (node.bearingDeg != null) return node.bearingDeg;
  const l = (floor.links ?? []).find((x) => x.medium === 'radio' && (x.a === node.id || x.b === node.id));
  const other = l && endpoint(floor, l.a === node.id ? l.b : l.a);
  return other ? bearingDeg(node.position, other.position) : undefined;
}

export interface Issue { level: 'error' | 'aviso'; text: string; ref?: string }

export interface LinkInfo {
  link: NetLink;
  a?: Endpoint;
  b?: Endpoint;
  /** Recta entre extremos y longitud de cable estimada (con holgura). */
  straightM: number;
  cableM: number;
  /** Tráfico de vídeo que pasa por el tramo hacia el rack (Mbps). */
  mbps: number;
  /** Capacidad útil (radio). */
  capacityMbps?: number;
  /** Peor despeje de la 1.ª zona de Fresnel (fracción; ≥ 0,6 es correcto). null = sin datos de relieve. */
  fresnelClear?: number | null;
  issues: Issue[];
}

export interface NetworkReport {
  links: Map<string, LinkInfo>;
  issues: Issue[];
  /** Cámaras sin ningún tramo. */
  unconnected: PlacedCamera[];
  /** Metros de cable por medio y producto. */
  cable: { medium: LinkMedium; productId: string; meters: number; count: number }[];
}

/** Perfil de un radioenlace: suelo (con curvatura), muros que cruza y línea entre antenas. */
export interface RadioProfile {
  D: number;
  /** Cota de la antena de cada extremo (suelo + altura), en m. */
  ha: number;
  hb: number;
  /** Suelo en cada punto: cota del terreno + abombamiento de la Tierra. */
  pts: { d: number; g: number }[];
  /** Muros y vallas que cruza: distancia, suelo y cota de su borde superior. */
  walls: { d: number; g: number; top: number }[];
  ghz: number;
  terrain: boolean;
  /** Peor despeje (1 = toda la 1.ª zona libre; < 0 = sin visión directa) y dónde ocurre. */
  worst: number;
  worstD: number;
}

export function radioProfile(project: Project, floor: Floor, a: { position: LatLng; heightM: number }, b: { position: LatLng; heightM: number }, ghz: number): RadioProfile | null {
  const D = distM(a.position, b.position);
  const useTerrain = terrainOn(project);
  const ea = useTerrain ? elevationAt(a.position) : 0;
  const eb = useTerrain ? elevationAt(b.position) : 0;
  if (ea == null || eb == null) return null;
  const ha = ea + a.heightM;
  const hb = eb + b.heightM;
  const brg = bearingDeg(a.position, b.position);
  const N = Math.min(120, Math.max(12, Math.round(D / 10)));
  const pts: RadioProfile['pts'] = [{ d: 0, g: ea }];
  let worst = Infinity;
  let worstD = 0;
  const check = (d1: number, top: number) => {
    if (D < 1) return;
    const line = ha + ((hb - ha) * d1) / D;
    const c = (line - top) / fresnelM(Math.max(d1, 0.1), Math.max(D - d1, 0.1), ghz);
    if (c < worst) { worst = c; worstD = d1; }
  };
  for (let i = 1; i < N; i++) {
    const d1 = (D * i) / N;
    const e = useTerrain ? elevationAt(dest(a.position, d1, brg)) : 0;
    if (e == null) return null;
    const g = e + earthBulgeM(d1, D - d1);
    pts.push({ d: d1, g });
    check(d1, g);
  }
  pts.push({ d: D, g: eb });
  const walls: RadioProfile['walls'] = [];
  for (const w of floor.walls) {
    if (!segmentCrossesWall(a.position, b.position, w)) continue;
    const A = toLocal(a.position, w.a);
    const B = toLocal(a.position, w.b);
    const T = toLocal(a.position, b.position);
    const den = T.x * (B.y - A.y) - T.y * (B.x - A.x);
    if (Math.abs(den) < 1e-9) continue;
    const t = (A.x * (B.y - A.y) - A.y * (B.x - A.x)) / den;
    const d1 = D * t;
    const g = (useTerrain ? elevationAt(dest(a.position, d1, brg)) ?? 0 : 0) + earthBulgeM(d1, D - d1);
    walls.push({ d: d1, g, top: g + w.heightM });
    check(d1, g + w.heightM);
  }
  if (D < 1 || worst === Infinity) worst = 1;
  return { D, ha, hb, pts, walls, ghz, terrain: useTerrain, worst, worstD };
}

/** Despeje de Fresnel de un radioenlace con relieve (si está disponible) y muros. */
function fresnelClearance(project: Project, floor: Floor, a: Endpoint, b: Endpoint, ghz: number): number | null {
  return radioProfile(project, floor, a, b, ghz)?.worst ?? null;
}

/** Análisis completo de la red de la planta: longitudes, tráfico, alcance y validaciones de arquitectura. */
export function analyzeNetwork(project: Project, floor: Floor = project.floors[0]): NetworkReport {
  const nodes = floor.nodes ?? [];
  const links = floor.links ?? [];
  const infos = new Map<string, LinkInfo>();
  const issues: Issue[] = [];

  // Grafo y tráfico: árbol en anchura desde los racks; cada cámara suma su vídeo a los tramos hasta el rack
  const adj = new Map<string, { to: string; link: string }[]>();
  for (const l of links) {
    adj.set(l.a, [...(adj.get(l.a) ?? []), { to: l.b, link: l.id }]);
    adj.set(l.b, [...(adj.get(l.b) ?? []), { to: l.a, link: l.id }]);
  }
  const parent = new Map<string, { from: string; link: string } | null>();
  const queue = nodes.filter((n) => n.kind === 'rack').map((n) => n.id);
  for (const r of queue) parent.set(r, null);
  while (queue.length) {
    const cur = queue.shift()!;
    for (const e of adj.get(cur) ?? []) {
      if (parent.has(e.to)) continue;
      // por una cámara no pasa la red (no es un switch)
      if (floor.devices.some((d) => d.id === cur)) continue;
      parent.set(e.to, { from: cur, link: e.link });
      queue.push(e.to);
    }
  }
  const traffic = new Map<string, number>();
  for (const cam of floor.devices) {
    if (!parent.has(cam.id)) continue;
    const mbps = cameraMbps(cam, project);
    let at = parent.get(cam.id);
    while (at) {
      traffic.set(at.link, (traffic.get(at.link) ?? 0) + mbps);
      at = parent.get(at.from);
    }
  }

  for (const l of links) {
    const a = endpoint(floor, l.a);
    const b = endpoint(floor, l.b);
    const li: LinkInfo = { link: l, a, b, straightM: 0, cableM: 0, mbps: traffic.get(l.id) ?? 0, issues: [] };
    infos.set(l.id, li);
    if (!a || !b) { li.issues.push({ level: 'error', text: 'Le falta uno de sus extremos (se ha borrado)', ref: l.id }); continue; }
    li.straightM = distM(a.position, b.position);
    const name = `${a.label}–${b.label}`;
    if (a.cam && b.cam) li.issues.push({ level: 'error', text: `${name}: dos cámaras no se unen directamente; pasa por un switch o una caja` });
    if (l.medium !== 'radio') {
      li.cableM = li.straightM * (1 + (l.slackPct ?? DEFAULT_SLACK) / 100) + Math.abs(a.heightM - b.heightM);
      if (l.medium === 'utp' && li.cableM > UTP_MAX_M) li.issues.push({ level: 'error', text: `${name}: ${Math.round(li.cableM)} m de UTP superan los 100 m de Ethernet; usa fibra o un switch intermedio` });
      else if (l.medium === 'utp' && li.cableM > UTP_WARN_M) li.issues.push({ level: 'aviso', text: `${name}: ${Math.round(li.cableM)} m de UTP, al límite de los 90 m de cable fijo` });
      if (l.medium === 'fibra' && (a.cam || b.cam)) li.issues.push({ level: 'aviso', text: `${name}: la cámara no tiene puerto de fibra; hace falta un conversor de medios (o un switch con SFP en la caja)` });
      const radioEnd = [a, b].find((x) => x.node?.kind === 'radio');
      const camEnd = [a, b].find((x) => x.cam);
      if (radioEnd && camEnd) {
        const r = radioOf(radioEnd.node!);
        if (!r?.poeOut) li.issues.push({ level: 'aviso', text: `${name}: la radio no da PoE a la cámara; pon un switch PoE en medio` });
      }
    } else {
      const ra = a.node && radioOf(a.node);
      const rb = b.node && radioOf(b.node);
      if (!ra || !rb) { li.issues.push({ level: 'error', text: `${name}: un radioenlace une dos nodos de tipo Radioenlace` }); continue; }
      if (Math.abs(ra.ghz - rb.ghz) > 1) li.issues.push({ level: 'error', text: `${name}: las dos radios trabajan en bandas distintas (${ra.ghz < 3 ? '2,4' : '5'} y ${rb.ghz < 3 ? '2,4' : '5'} GHz)` });
      // El enlace llega hasta donde llegue la radio más corta de las dos: las dos tienen que verse
      const short = ra.maxM <= rb.maxM ? { e: a, r: ra } : { e: b, r: rb };
      const maxM = short.r.maxM;
      const practical = maxM * RADIO_PRACTICAL;
      const kmTxt = (m: number) => `${(m / 1000).toLocaleString('es-ES', { maximumFractionDigits: 2 })} km`;
      const prod = netProduct(short.e.node!.productId);
      const who = `${short.e.label}${prod ? ` (${prod.generic ? 'genérico' : prod.id})` : ''}`;
      const both = Math.abs(ra.maxM - rb.maxM) < 1;
      if (li.straightM > maxM) li.issues.push({ level: 'error', text: both
        ? `${name}: ${kmTxt(li.straightM)} superan el alcance de ficha de las dos radios (${kmTxt(maxM)}); elige un modelo de más alcance`
        : `${name}: ${kmTxt(li.straightM)} y ${who} solo llega a ${kmTxt(maxM)} de ficha. Un enlace llega hasta donde llegue la radio más corta: aunque el haz de la otra cubra la distancia, elige para ${short.e.label} un modelo de más alcance` });
      else if (li.straightM > practical) li.issues.push({ level: 'aviso', text: `${name}: ${kmTxt(li.straightM)}, por encima del alcance práctico de ${who} (~${kmTxt(practical)}, el 70 % de su ficha de ${kmTxt(maxM)})` });
      // Apuntamiento: cada radio debe ver a la otra dentro de su haz
      for (const [me, rr, other] of [[a, ra, b], [b, rb, a]] as const) {
        const brg = radioBearing(floor, me.node!);
        if (brg == null || rr.beamDeg >= 360) continue;
        const off = Math.abs(angleDiff(brg, bearingDeg(me.position, other.position)));
        if (off <= rr.beamDeg / 2) continue;
        const fixed = me.node!.bearingDeg != null;
        const mine = links.filter((x) => x.medium === 'radio' && (x.a === me.id || x.b === me.id));
        const aimed = !fixed && mine.length > 1 ? endpoint(floor, mine[0].a === me.id ? mine[0].b : mine[0].a) : undefined;
        const why = aimed
          ? `${me.label} apunta a ${aimed.label} (su primer radioenlace) y ${other.label} le queda a ${Math.round(off)}°, fuera de su haz de ±${Math.round(rr.beamDeg / 2)}°. Una radio no mira a dos sitios a la vez: para repetir, pon otra radio junto a ${me.label} unida por cable, o una estación base con más apertura`
          : `${other.label} queda fuera del haz de ${me.label} (${Math.round(off)}° del eje; el haz abre ±${Math.round(rr.beamDeg / 2)}°)${fixed ? '; cambia su orientación o pulsa «Auto»' : ''}`;
        li.issues.push({ level: 'error', text: `${name}: ${why}` });
      }
      li.capacityMbps = Math.min(radioRealMbps(ra), radioRealMbps(rb));
      const fc = fresnelClearance(project, floor, a, b, (ra.ghz + rb.ghz) / 2);
      li.fresnelClear = fc;
      if (fc != null && fc < 0) li.issues.push({ level: 'error', text: `${name}: sin visión directa (el relieve o un muro corta la línea entre antenas); sube los mástiles` });
      else if (fc != null && fc < 0.6) li.issues.push({ level: 'aviso', text: `${name}: la 1.ª zona de Fresnel solo está despejada al ${Math.round(Math.max(fc, 0) * 100)} % (se recomienda ≥ 60 %); sube los mástiles` });
      if (li.mbps > li.capacityMbps) li.issues.push({ level: 'error', text: `${name}: ${Math.round(li.mbps)} Mbps de vídeo superan los ~${Math.round(li.capacityMbps)} Mbps reales del enlace` });
      else if (li.mbps > li.capacityMbps * 0.7) li.issues.push({ level: 'aviso', text: `${name}: ${Math.round(li.mbps)} Mbps, más del 70 % de la capacidad real (~${Math.round(li.capacityMbps)} Mbps)` });
    }
  }

  // Radios con varios enlaces: estación base punto-multipunto
  for (const n of nodes) {
    if (n.kind !== 'radio') continue;
    const r = radioOf(n)!;
    const radioLinks = links.filter((l) => l.medium === 'radio' && (l.a === n.id || l.b === n.id));
    if (radioLinks.length > 1) {
      if (r.mode === 'ptp') issues.push({ level: 'error', text: `${n.label}: es un puente punto a punto y tiene ${radioLinks.length} radioenlaces; usa una estación base punto-multipunto`, ref: n.id });
      else if (r.maxCpe && radioLinks.length > r.maxCpe) issues.push({ level: 'error', text: `${n.label}: ${radioLinks.length} clientes, más de los ${r.maxCpe} que admite`, ref: n.id });
      const total = radioLinks.reduce((s, l) => s + (infos.get(l.id)?.mbps ?? 0), 0);
      const cap = radioRealMbps(r);
      if (total > cap) issues.push({ level: 'error', text: `${n.label}: sus clientes suman ${Math.round(total)} Mbps y la base reparte ~${Math.round(cap)} Mbps reales`, ref: n.id });
    }
    if (r.needsAntenna && !netProduct(n.antennaId)?.antenna) issues.push({ level: 'aviso', text: `${n.label}: elige la antena de la estación base`, ref: n.id });
    if (!links.some((l) => l.medium !== 'radio' && (l.a === n.id || l.b === n.id))) issues.push({ level: 'aviso', text: `${n.label}: la radio no tiene cable a un switch, una caja o el rack`, ref: n.id });
  }

  const linked = new Set(links.flatMap((l) => [l.a, l.b]));
  const unconnected = nodes.length || links.length ? floor.devices.filter((d) => !d.parentId && !linked.has(d.id)) : [];
  if (unconnected.length) issues.push({ level: 'aviso', text: `Cámaras sin conexión: ${unconnected.map((c) => c.label).join(', ')}` });
  if (links.length && !nodes.some((n) => n.kind === 'rack')) issues.push({ level: 'error', text: 'Falta el rack de comunicaciones (donde está el grabador): la red no tiene adónde llegar' });
  else {
    const orphan = floor.devices.filter((d) => linked.has(d.id) && !parent.has(d.id));
    if (orphan.length) issues.push({ level: 'error', text: `Sin camino hasta el rack: ${orphan.map((c) => c.label).join(', ')}` });
  }
  for (const li of infos.values()) issues.push(...li.issues.map((x) => ({ ...x, ref: li.link.id })));

  const cable = new Map<string, { medium: LinkMedium; productId: string; meters: number; count: number }>();
  for (const li of infos.values()) {
    if (li.link.medium === 'radio') continue;
    const pid = li.link.productId ?? `GEN-${li.link.medium.toUpperCase()}`;
    const c = cable.get(pid) ?? { medium: li.link.medium, productId: pid, meters: 0, count: 0 };
    c.meters += li.cableM;
    c.count++;
    cable.set(pid, c);
  }
  return { links: infos, issues, unconnected, cable: [...cable.values()] };
}

/** Capas del mapa: tramos (coloreados por medio) y haces de las radios. */
export function networkGeo(project: Project, floor: Floor, rep: NetworkReport, selectedId: string | null) {
  const lines: GeoJSON.Feature[] = [];
  for (const li of rep.links.values()) {
    if (!li.a || !li.b) continue;
    lines.push({
      type: 'Feature',
      properties: { id: li.link.id, medium: li.link.medium, selected: li.link.id === selectedId, bad: li.issues.some((x) => x.level === 'error') },
      geometry: { type: 'LineString', coordinates: [toPos(li.a.position), toPos(li.b.position)] },
    });
  }
  const beams: GeoJSON.Feature[] = [];
  for (const n of floor.nodes ?? []) {
    const r = radioOf(n);
    if (!r) continue;
    const brg = radioBearing(floor, n);
    if (brg == null && r.beamDeg < 360) continue; // sin pareja ni orientación: aún no apunta a ningún sitio
    const far = (floor.links ?? [])
      .filter((l) => l.medium === 'radio' && (l.a === n.id || l.b === n.id))
      .map((l) => rep.links.get(l.id)?.straightM ?? 0);
    const radius = Math.min(r.practicalM, Math.max(60, ...far.map((d) => d * 1.15)));
    const ring = r.beamDeg >= 360 ? sectorRing(n.position, 0, radius, 0, 360) : sectorRing(n.position, 0, radius, brg! - r.beamDeg / 2, brg! + r.beamDeg / 2);
    beams.push({ type: 'Feature', properties: { id: n.id, selected: n.id === selectedId }, geometry: { type: 'Polygon', coordinates: [ring] } });
  }
  void project;
  return {
    netLinks: { type: 'FeatureCollection', features: lines } as GeoJSON.FeatureCollection,
    netBeams: { type: 'FeatureCollection', features: beams } as GeoJSON.FeatureCollection,
  };
}
