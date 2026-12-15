import { useMemo, useState } from 'react';
import PpmCalculator from './PpmCalculator';
import type { CameraProduct, Category, Project } from '../../types';
import { BRANDS, CATALOG, FORM_LABEL, brandOf, refOf } from '../../data/catalog';
import { useStore } from '../../store/store';
import { CATEGORIES_FOR, TYPE_LABEL } from '../ProjectTypes';
import { mapRef } from '../../lib/mapRef';
import CameraIcon, { FORM_NAME } from '../CameraIcon';
import ProductThumb from '../ProductThumb';
import { GENERIC_KIND_LABEL } from '../../lib/generic';

/** Filtro de resolución (MP nominales; las térmicas por resolución térmica). */
const MP_BUCKETS: Record<string, (p: CameraProduct) => boolean> = {
  '2 MP': (p) => p.category !== 'termica' && p.resolution.mp <= 2.5,
  '3-4 MP': (p) => p.category !== 'termica' && p.resolution.mp > 2.5 && p.resolution.mp <= 4.5,
  '5-6 MP': (p) => p.category !== 'termica' && p.resolution.mp > 4.5 && p.resolution.mp <= 7,
  '8 MP (4K)': (p) => p.category !== 'termica' && p.resolution.mp > 7 && p.resolution.mp <= 9,
  '12 MP o más': (p) => p.category !== 'termica' && p.resolution.mp > 9,
  'Térmica 256 o menos': (p) => !!p.thermal && p.thermal.w <= 256,
  'Térmica 384/400': (p) => !!p.thermal && p.thermal.w > 256 && p.thermal.w <= 400,
  'Térmica 640 o más': (p) => !!p.thermal && p.thermal.w >= 640,
};
import { defaultCamera } from './placement';

const CHIPS: { id: Category; label: string }[] = [
  { id: 'ip', label: 'Cámaras IP' },
  { id: 'termica', label: 'Térmicas' },
  { id: 'lpr', label: 'LPR' },
  { id: 'ptz', label: 'PTZ' },
];

const isLpr = (p: CameraProduct) => p.category === 'lpr' || !!p.lpr;

/** Ficha del catálogo: «CÁMARA IP · BULLET», «4 MP (2688×1520) · IR 40 m», «Lente varifocal 2,8–12 mm». */
const num = (n: number) => String(n).replace('.', ',');
export const typeLine = (p: CameraProduct) =>
  `${p.category === 'termica' ? 'Cámara térmica' : p.category === 'ptz' ? 'Cámara PTZ' : p.category === 'lpr' ? 'Cámara LPR' : 'Cámara IP'} · ${FORM_NAME[p.form]}`;
export const resIrLine = (p: CameraProduct) => {
  const res = p.category === 'termica' && p.thermal
    ? `Térmica ${p.thermal.w}×${p.thermal.h} · ${num(p.thermal.pitchUm)} µm`
    : `${num(p.resolution.mp)} MP (${p.resolution.w}×${p.resolution.h})`;
  return p.irM ? `${res} · IR ${p.irM} m` : res;
};
export const lensLine = (p: CameraProduct) =>
  p.lens.maxMm > p.lens.minMm
    ? `Lente ${p.lens.type === 'motorizada' ? 'motorizada' : 'varifocal'} ${num(p.lens.minMm)}–${num(p.lens.maxMm)} mm${p.category === 'ptz' || p.form === 'ptz' ? ` (${Math.round(p.lens.maxMm / p.lens.minMm)}x)` : ''}`
    : `Lente fija ${num(p.lens.minMm)} mm`;

const lensText = (p: CameraProduct) =>
  p.lens.maxMm > p.lens.minMm ? `${p.lens.minMm}–${p.lens.maxMm} mm` : `${p.lens.minMm} mm`;

export const productSummary = (p: CameraProduct) =>
  [p.category === 'termica' ? `Térmica ${p.thermal?.w}×${p.thermal?.h}` : `${FORM_LABEL[p.form]} ${p.resolution.mp} MP`, lensText(p), p.irM ? `IR ${p.irM} m` : null]
    .filter(Boolean)
    .join(' · ');

const isPtz = (p: CameraProduct) => p.category === 'ptz' || p.form === 'ptz';
/** Aumentos de una PTZ: los de la descripción («25x»); si no, máx/mín de la focal. */
const zoomOf = (p: CameraProduct): number | undefined => {
  const m = /(?:^|[^\d.])(\d{1,2})\s?[xX](?![\d])/.exec(p.description ?? '');
  if (m) return Number(m[1]);
  return p.lens.maxMm > p.lens.minMm ? Math.round(p.lens.maxMm / p.lens.minMm) : undefined;
};

/** Focales más pedidas: se muestran como botones; el resto, en el desplegable. */
const COMMON_FOCALS = [2.8, 4, 6, 8, 12];

export default function CatalogPanel({ project, readOnly }: { project: Project; readOnly: boolean }) {
  const allowed = CATEGORIES_FOR[project.type];
  const [q, setQ] = useState('');
  const [ppmOpen, setPpmOpen] = useState(false);
  const [cats, setCats] = useState<Category[]>([]);
  const [lensF, setLensF] = useState<'all' | 'fija' | 'vari'>('all');
  const [mpF, setMpF] = useState<string>('');
  const [irF, setIrF] = useState<number>(0);
  const [formF, setFormF] = useState<CameraProduct['form'] | ''>('');
  const [focalF, setFocalF] = useState<number>(0);
  /** Lente concreta (visibles fijas: mm) o zoom (PTZ: aumentos). */
  const [lensMm, setLensMm] = useState<number>(0);
  const [zoomF, setZoomF] = useState<number>(0);
  const isPtzView = (cats.length === 1 && cats[0] === 'ptz') || formF === 'ptz';
  const isThermalTab = cats.length === 1 && cats[0] === 'termica';
  const nFilters = (lensF !== 'all' ? 1 : 0) + (mpF ? 1 : 0) + (irF ? 1 : 0) + (formF ? 1 : 0) + (focalF ? 1 : 0) + (lensMm ? 1 : 0) + (zoomF ? 1 : 0);
  const clearFilters = () => { setLensF('all'); setMpF(''); setIrF(0); setFormF(''); setFocalF(0); setLensMm(0); setZoomF(0); };
  const setTab = (c: Category | null) => { setCats(c ? [c] : []); setMpF(''); setFocalF(0); setLensMm(0); setZoomF(0); if (c === 'termica') { setIrF(0); setFormF(''); } };
  /** Focales de las térmicas del catálogo (para filtrar por lente). */
  const thermalFocals = useMemo(
    () => [...new Set(CATALOG.filter((p) => p.category === 'termica').map((p) => p.lens.minMm))].sort((a, b) => a - b),
    [],
  );
  /** Focales fijas de las visibles y zooms de las PTZ del catálogo. */
  const visibleFocals = useMemo(
    () => [...new Set(CATALOG.filter((p) => p.category !== 'termica' && !isPtz(p) && p.lens.maxMm === p.lens.minMm).map((p) => p.lens.minMm))].sort((a, b) => a - b),
    [],
  );
  const zooms = useMemo(() => [...new Set(CATALOG.filter(isPtz).map(zoomOf).filter((z): z is number => !!z && z > 1))].sort((a, b) => a - b), []);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [limit, setLimit] = useState<Record<string, number>>({});
  const PAGE = 40;
  const floor = project.floors[0];
  const onMap = new Set(floor.devices.map((d) => d.productId));

  const filtered = useMemo(() => {
    const qq = q.trim().toLowerCase();
    const lprFirst = project.type === 'lpr';
    return CATALOG.filter((p) => allowed.includes(p.category))
      .filter((p) => !cats.length || cats.includes(p.category) || (cats.includes('lpr') && !!p.lpr))
      .filter((p) => lensF === 'all' || (lensF === 'fija' ? p.lens.maxMm === p.lens.minMm : p.lens.maxMm > p.lens.minMm))
      .filter((p) => !mpF || MP_BUCKETS[mpF](p))
      .filter((p) => !irF || (p.irM ?? 0) >= irF)
      .filter((p) => !formF || p.form === formF)
      .filter((p) => !lensMm || (!isPtz(p) && p.category !== 'termica' && lensMm >= p.lens.minMm - 0.05 && lensMm <= p.lens.maxMm + 0.05))
      .filter((p) => !zoomF || (isPtz(p) && zoomOf(p) === zoomF))
      .filter((p) => !focalF || (p.category === 'termica' && focalF >= p.lens.minMm - 0.05 && focalF <= p.lens.maxMm + 0.05))
      .filter((p) => !qq || `${p.id} ${p.manufacturerRef ?? ''} ${p.brand} ${p.family ?? ''} ${p.description ?? ''}`.toLowerCase().includes(qq))
      // En proyectos LPR, primero las que leen matrículas
      .sort((a, b) => (lprFirst ? Number(isLpr(b)) - Number(isLpr(a)) : 0));
  }, [q, cats, lensF, mpF, irF, formF, focalF, lensMm, zoomF, allowed, project.type]);

  const place = (p: CameraProduct) => placeId(p.id);
  const placeId = (id: string) => {
    const m = mapRef.current;
    if (!m || readOnly) return;
    const c = m.getCenter();
    const s = useStore.getState();
    const cam = defaultCamera(id, { lat: c.lat, lng: c.lng }, project, floor);
    if (typeof cam === 'string') return s.showToast(cam);
    s.select({ kind: 'camera', id: s.addCamera(cam) });
  };

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-vt-line px-4 pb-3 pt-4">
        <div className="mb-2 flex items-center justify-between">
          <span className="font-title text-[17px] font-semibold text-vt-ink">Catálogo</span>
          <span className="text-[11px] text-[#9a9a9a]" title="El tipo de proyecto solo filtra">Proyecto {TYPE_LABEL[project.type].toLowerCase()}</span>
        </div>
        <div className="flex h-10 items-center gap-2 rounded-lg bg-[#f1f1f1] px-3">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#8a8a8a" strokeWidth="2.2"><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg>
          <input className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-[#8a8a8a]" placeholder="Referencia o modelo" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="tabs mt-3 !gap-4 text-[14px]">
          <button className={!cats.length ? 'tab-on' : 'tab'} onClick={() => setTab(null)}>Todas</button>
          {CHIPS.filter((c) => allowed.includes(c.id)).map((c) => (
            <button key={c.id} className={cats.includes(c.id) ? 'tab-on' : 'tab'} onClick={() => setTab(c.id)}>{c.label}</button>
          ))}
        </div>
        {isThermalTab ? (
          <div className="mt-2.5 grid grid-cols-2 gap-1.5">
            <select aria-label="Lente térmica" className="rounded-lg border border-slate-300 px-2 py-1 text-xs" value={focalF} onChange={(e) => setFocalF(Number(e.target.value))}>
              <option value={0}>Toda lente</option>
              {thermalFocals.map((f) => <option key={f} value={f}>Lente {String(f).replace('.', ',')} mm</option>)}
            </select>
            <select aria-label="Resolución térmica" className="rounded-lg border border-slate-300 px-2 py-1 text-xs" value={mpF} onChange={(e) => setMpF(e.target.value)}>
              <option value="">Toda resolución</option>
              {Object.keys(MP_BUCKETS).filter((k) => k.startsWith('Térmica')).map((k) => <option key={k} value={k}>{k.replace('Térmica ', '')} px</option>)}
            </select>
          </div>
        ) : (
          <>
            <div className="mt-2.5 flex gap-1.5">
              {(['all', 'fija', 'vari'] as const).map((l) => (
                <button key={l} className={lensF === l ? 'chip-on' : 'chip'} onClick={() => setLensF(l)}>
                  {l === 'all' ? 'Toda lente' : l === 'fija' ? 'Fija' : 'Varifocal'}
                </button>
              ))}
            </div>
            <div className="mt-2 grid grid-cols-1 gap-1.5">
              {isPtzView ? (
                <select aria-label="Zoom" className="rounded-lg border border-slate-300 px-2 py-1 text-xs" value={zoomF} onChange={(e) => setZoomF(Number(e.target.value))}>
                  <option value={0}>Todo zoom</option>
                  {zooms.map((z) => <option key={z} value={z}>Zoom ×{z}</option>)}
                </select>
              ) : (
                <div>
                  <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[#8a8a8a]" title="Cámaras con esa focal: fijas de ese tamaño y varifocales que la incluyen">Tamaño de lente</div>
                  <div className="flex flex-wrap items-center gap-1">
                    {COMMON_FOCALS.map((f) => (
                      <button key={f} className={`${lensMm === f ? 'chip-on' : 'chip'} !px-2`} onClick={() => setLensMm(lensMm === f ? 0 : f)}>
                        {String(f).replace('.', ',')} mm
                      </button>
                    ))}
                    <select aria-label="Otra focal" className="rounded-lg border border-slate-300 px-2 py-1 text-xs" value={COMMON_FOCALS.includes(lensMm) ? 0 : lensMm} onChange={(e) => setLensMm(Number(e.target.value))}>
                      <option value={0}>Otra…</option>
                      {visibleFocals.filter((f) => !COMMON_FOCALS.includes(f)).map((f) => <option key={f} value={f}>{String(f).replace('.', ',')} mm</option>)}
                    </select>
                  </div>
                </div>
              )}
            </div>
            <div className="mt-2 grid grid-cols-2 gap-1.5">
              <select aria-label="Resolución" className="rounded-lg border border-slate-300 px-2 py-1 text-xs" value={mpF} onChange={(e) => setMpF(e.target.value)}>
                <option value="">Toda resolución</option>
                {Object.keys(MP_BUCKETS).filter((k) => !k.startsWith('Térmica') || !cats.length).map((k) => <option key={k} value={k}>{k}</option>)}
              </select>
              <select aria-label="Alcance IR" className="rounded-lg border border-slate-300 px-2 py-1 text-xs" value={irF} onChange={(e) => setIrF(Number(e.target.value))}>
                <option value={0}>Cualquier IR</option>
                {[20, 30, 40, 50, 60, 80, 100, 150, 200].map((v) => <option key={v} value={v}>IR ≥ {v} m</option>)}
              </select>
            </div>
            <div className="mt-2 flex flex-wrap gap-1">
              {(['bullet', 'domo', 'turret', 'ptz', 'fisheye'] as const).map((f) => (
                <button key={f} title={FORM_NAME[f]} className={`${formF === f ? 'chip-on' : 'chip'} flex items-center gap-1 !px-2`} onClick={() => setFormF(formF === f ? '' : f)}>
                  <CameraIcon form={f} size={14} /> {FORM_NAME[f]}
                </button>
              ))}
            </div>
          </>
        )}
        <div className="mt-2 flex items-center justify-between text-[12px] text-[#8a8a8a]">
          <span>{filtered.length.toLocaleString('es-ES')} cámaras</span>
          {nFilters > 0 && <button className="font-semibold text-vt-red" onClick={clearFilters}>Quitar filtros ({nFilters})</button>}
        </div>
      </div>
      <div className="flex-1 overflow-y-auto p-3">
        <button className="mb-3 flex w-full items-center justify-between rounded-xl border border-slate-200 px-2.5 py-2 text-left hover:border-vt-red" onClick={() => setPpmOpen(true)}>
          <span>
            <span className="block text-sm font-semibold">Calculadora de píxeles por metro</span>
            <span className="block text-[11px] text-slate-500">Analíticas de comportamiento (EPI, chaleco, gafas…): qué óptica y resolución necesito</span>
          </span>
          <span className="text-vt-red">→</span>
        </button>
        {ppmOpen && <PpmCalculator onClose={() => setPpmOpen(false)} />}
        {!readOnly && (
          <div className="mb-3 rounded-xl border border-dashed border-slate-300 p-2.5">
            <div className="text-sm font-semibold">Cámara genérica</div>
            <div className="mb-2 text-[11px] text-slate-500">Para una cámara fuera de catálogo: luego escribes sus datos.</div>
            <div className="flex flex-wrap gap-1.5">
              {(['visible', 'termica', 'biespectro'] as const).map((k) => (
                <button
                  key={k}
                  draggable
                  onDragStart={(e) => { e.dataTransfer.setData('text/x-product', `GENERICA:${k}`); e.dataTransfer.effectAllowed = 'copy'; }}
                  onClick={() => placeId(`GENERICA:${k}`)}
                  className="chip cursor-grab"
                  title="Arrastra al mapa o pulsa para colocar en el centro"
                >
                  + {GENERIC_KIND_LABEL[k]}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="section-title mb-2 px-1">Marcas</div>
        {BRANDS.map((b) => {
          const items = filtered.filter((p) => brandOf(p) === b.name);
          const isOpen = open[b.name] ?? (q.trim().length > 1 && items.length > 0);
          const shown = items.slice(0, limit[b.name] ?? PAGE);
          return (
            <div key={b.name} className="mb-1">
              <button
                onClick={() => setOpen({ ...open, [b.name]: !isOpen })}
                className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-sm ${isOpen ? 'bg-vt-soft font-semibold text-vt-red2' : 'hover:bg-slate-50'}`}
              >
                <span>{isOpen ? '▾' : '▸'} {b.name}{b.pending && <span title="Nombre pendiente de confirmar" className="ml-1 text-amber-600">*</span>}</span>
                <span className="text-[11px] font-normal text-slate-500">{b.note ? `${b.note} · ` : ''}{items.length}</span>
              </button>
              {isOpen && (
                <div className="mt-1 space-y-1.5 pl-1">
                  {items.length === 0 && <div className="px-2 py-1 text-xs text-slate-400">Sin productos en el catálogo de prueba</div>}
                  {shown.map((p) => (
                    <div
                      key={p.id}
                      draggable={!readOnly}
                      onDragStart={(e) => { e.dataTransfer.setData('text/x-product', p.id); e.dataTransfer.effectAllowed = 'copy'; }}
                      className={`group rounded-md border px-2.5 py-2.5 ${onMap.has(p.id) ? 'border-vt-red bg-vt-soft/40' : 'border-transparent border-b-[#eee] hover:border-slate-300 hover:bg-white'} ${readOnly ? '' : 'cursor-grab'}`}
                    >
                      {/* Referencia completa arriba */}
                      <div className="flex items-start gap-2">
                        <div className="min-w-0 flex-1 break-words font-title text-[15px] font-semibold leading-tight text-vt-ink" title={p.description ? `${p.id} · ${p.description}` : p.id}>{refOf(p)}</div>
                        {!readOnly && (
                          <button onClick={() => place(p)} title="Colocar en el centro del mapa" className="grid h-7 w-7 shrink-0 place-items-center rounded-md border border-vt-red font-bold text-vt-red hover:bg-vt-soft">+</button>
                        )}
                      </div>
                      {/* Debajo, la foto y lo más relevante */}
                      <div className="mt-1.5 flex gap-2.5">
                        <ProductThumb p={p} size={46} />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[#8a8a8a]">
                            <CameraIcon form={p.form} size={14} className="shrink-0" />
                            {typeLine(p)}
                          </div>
                          <div className="mt-0.5 text-[12.5px] text-vt-ink">{resIrLine(p)}</div>
                          <div className="text-[12.5px] text-vt-ink">{lensLine(p)}</div>
                        </div>
                      </div>
                      {(p.lpr || !!p.channels?.length || onMap.has(p.id) || !p.active || !!p.specsPending?.length) && (
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {onMap.has(p.id) && <span className="badge bg-vt-soft !text-[10px] text-vt-red2">En mapa</span>}
                          {!!p.channels?.length && <span className="badge bg-teal-100 !text-[10px] text-teal-800" title="Graba varios canales">{p.channels.length + 1} CH</span>}
                          {p.lpr && <span className="badge bg-sky-100 !text-[10px] text-sky-800" title="Según su ficha web lee matrículas">Lee matrículas</span>}
                          {!p.active && <span className="badge bg-amber-100 !text-[10px] text-amber-800">No activo en web</span>}
                          {!!p.specsPending?.length && <span className="badge bg-amber-50 !text-[10px] text-amber-700" title={`Pendiente: ${p.specsPending.join(', ')}`}>Datos estimados</span>}
                        </div>
                      )}
                    </div>
                  ))}
                  {items.length > shown.length && (
                    <button className="w-full rounded-lg py-1.5 text-xs font-semibold text-vt-red hover:bg-vt-soft" onClick={() => setLimit({ ...limit, [b.name]: shown.length + PAGE })}>
                      Mostrar más ({items.length - shown.length})
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="border-t p-3 text-xs text-slate-500">Arrastra al mapa o pulsa <b>+</b> para colocar en el centro. <kbd>Ctrl+C</kbd> / <kbd>Ctrl+V</kbd> copia y pega la cámara seleccionada (se pega donde esté el ratón); <kbd>Supr</kbd> la borra.</div>
    </div>
  );
}
