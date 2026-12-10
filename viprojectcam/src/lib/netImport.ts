import * as XLSX from 'xlsx';
import type { NetProduct } from '../data/network';
import { allNetProducts } from '../data/network';

/** Columnas del Excel de productos de comunicaciones (la primera fila son estos títulos). */
export const NET_COLUMNS = [
  'Tipo', 'Referencia', 'Marca', 'Descripción',
  'Banda (GHz)', 'Distancia (m)', 'Apertura (°)', 'Ganancia (dBi)', 'Caudal radio (Mbps)', 'Puerto (Mbps)',
  'Modo (PtP/PtMP)', 'Máx. clientes', 'Kit de 2 (sí/no)', 'Antena externa (sí/no)', 'Consumo (W)', 'Salidas PoE', 'Notas',
] as const;

const TYPES: Record<string, NetProduct['kind']> = {
  rack: 'rack', armario: 'rack', caja: 'caja', cofre: 'caja', switch: 'switch', conmutador: 'switch',
  radio: 'radio', radioenlace: 'radio', puente: 'radio', antena: 'antena', utp: 'utp', cable: 'utp', cobre: 'utp', fibra: 'fibra',
};
const TYPE_NAME: Record<NetProduct['kind'], string> = { rack: 'Rack', caja: 'Caja', switch: 'Switch', radio: 'Radio', antena: 'Antena', utp: 'UTP', fibra: 'Fibra' };

const norm = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const num = (v: unknown) => {
  if (typeof v === 'number') return v;
  const m = String(v ?? '').replace(',', '.').match(/-?\d+(\.\d+)?/);
  return m ? parseFloat(m[0]) : undefined;
};
const yes = (v: unknown) => /^(s|si|y|yes|x|1|true|verdadero)$/.test(norm(v));

function kindOf(v: unknown): NetProduct['kind'] | undefined {
  const t = norm(v);
  if (!t) return undefined;
  if (TYPES[t]) return TYPES[t];
  const hit = Object.keys(TYPES).find((k) => t.split(' ').includes(k) || t.startsWith(k));
  return hit ? TYPES[hit] : undefined;
}

/** Descarga el Excel con todos los productos de red actuales: sirve de plantilla para editar y volver a subir. */
export function downloadNetTemplate() {
  const rows = allNetProducts().filter((p) => !p.generic).map((p) => {
    const r = p.radio;
    const a = p.antenna;
    return [
      TYPE_NAME[p.kind], p.id, p.brand, p.name,
      r?.ghz ?? '', r?.maxM ?? a?.maxM ?? '', r?.beamDeg ?? a?.beamDeg ?? '', r?.gainDbi ?? a?.gainDbi ?? '', r?.phyMbps ?? '', r?.portMbps ?? '',
      r ? (r.mode === 'ptp' ? 'PtP' : 'PtMP') : '', r?.maxCpe ?? '', p.kit2 ? 'sí' : '', r?.needsAntenna ? 'sí' : '', r?.powerW ?? '', r?.poeOut ?? '', p.note ?? '',
    ];
  });
  const ws = XLSX.utils.aoa_to_sheet([[...NET_COLUMNS], ...rows]);
  ws['!cols'] = NET_COLUMNS.map((c) => ({ wch: c === 'Descripción' ? 56 : c === 'Referencia' ? 20 : Math.max(10, c.length + 2) }));
  const help = XLSX.utils.aoa_to_sheet([
    ['Cómo rellenar'],
    ['Tipo: Rack, Caja, Switch, Radio, Antena, UTP o Fibra.'],
    ['Referencia, Marca y Descripción: obligatorias. Si la referencia ya existe, la fila la sustituye.'],
    ['Radios: Banda (2,4 o 5), Distancia de la ficha en metros, Apertura del haz en grados, Caudal de radio y del puerto (100 o 1000), Modo PtP o PtMP y Máx. clientes.'],
    ['Antenas (para radios con antena externa): Distancia, Apertura y Ganancia.'],
    ['Kit de 2: «sí» si la caja trae las dos radios de un punto a punto.'],
    ['No pongas precios ni stock: no se usan.'],
  ]);
  help['!cols'] = [{ wch: 110 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Productos');
  XLSX.utils.book_append_sheet(wb, help, 'Ayuda');
  XLSX.writeFile(wb, 'Viprojectcam_productos_red.xlsx');
}

export interface NetImportResult { products: NetProduct[]; errors: string[] }

/** Lee el Excel de productos de red (primera hoja, títulos en la primera fila). */
export function parseNetProducts(data: ArrayBuffer): NetImportResult {
  const wb = XLSX.read(data, { type: 'array' });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, blankrows: false, defval: '' });
  const errors: string[] = [];
  if (!rows.length) return { products: [], errors: ['El Excel está vacío'] };
  const head = rows[0].map(norm);
  const col = (name: string) => head.indexOf(norm(name));
  const ix = Object.fromEntries(NET_COLUMNS.map((c) => [c, col(c)])) as Record<(typeof NET_COLUMNS)[number], number>;
  if (ix.Tipo < 0 || ix.Referencia < 0) return { products: [], errors: ['Faltan las columnas «Tipo» y «Referencia» en la primera fila (descarga la plantilla)'] };
  const products: NetProduct[] = [];
  const seen = new Set<string>();
  rows.slice(1).forEach((r, i) => {
    const get = (c: (typeof NET_COLUMNS)[number]) => (ix[c] >= 0 ? r[ix[c]] : '');
    const line = i + 2;
    const id = String(get('Referencia') ?? '').trim();
    if (!id) return;
    const kind = kindOf(get('Tipo'));
    if (!kind) return errors.push(`Fila ${line} (${id}): tipo «${String(get('Tipo'))}» no reconocido`);
    if (id.toUpperCase().startsWith('GEN-')) return errors.push(`Fila ${line}: las referencias GEN- están reservadas para los genéricos`);
    if (seen.has(id)) errors.push(`Fila ${line}: ${id} está repetida; vale la última`);
    seen.add(id);
    const p: NetProduct = { id, kind, brand: String(get('Marca') || '').trim() || '—', name: String(get('Descripción') || '').trim() || id };
    const note = String(get('Notas') || '').trim();
    if (note) p.note = note;
    if (yes(get('Kit de 2 (sí/no)'))) p.kit2 = true;
    if (kind === 'radio') {
      const ghz = num(get('Banda (GHz)'));
      const maxM = num(get('Distancia (m)'));
      const beamDeg = num(get('Apertura (°)'));
      const external = yes(get('Antena externa (sí/no)'));
      if (!maxM || (!beamDeg && !external)) errors.push(`Fila ${line} (${id}): a la radio le falta la distancia o la apertura; se usan 1 km y 30°`);
      const modeTxt = norm(get('Modo (PtP/PtMP)'));
      p.radio = {
        ghz: ghz && ghz < 3 ? 2.44 : ghz && ghz > 50 ? ghz : 5.5,
        maxM: maxM ?? 1000,
        beamDeg: beamDeg ?? (external ? 90 : 30),
        gainDbi: num(get('Ganancia (dBi)')),
        phyMbps: num(get('Caudal radio (Mbps)')) ?? 867,
        portMbps: num(get('Puerto (Mbps)')) ?? 1000,
        mode: modeTxt.includes('ptmp') || modeTxt.includes('multi') ? 'ptmp' : 'ptp',
        maxCpe: num(get('Máx. clientes')),
        needsAntenna: external || undefined,
        powerW: num(get('Consumo (W)')),
        poeOut: num(get('Salidas PoE')),
      };
    }
    if (kind === 'antena') {
      const maxM = num(get('Distancia (m)'));
      const beamDeg = num(get('Apertura (°)'));
      if (!maxM || !beamDeg) errors.push(`Fila ${line} (${id}): a la antena le falta la distancia o la apertura`);
      p.antenna = { gainDbi: num(get('Ganancia (dBi)')) ?? 0, beamDeg: beamDeg ?? 90, maxM: maxM ?? 1000 };
    }
    const at = products.findIndex((x) => x.id === id);
    if (at >= 0) products[at] = p;
    else products.push(p);
  });
  return { products, errors };
}
