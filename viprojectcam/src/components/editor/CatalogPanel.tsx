import { useMemo, useState } from 'react';
import type { CameraProduct, Category, Project } from '../../types';
import { BRANDS, CATALOG, CATEGORY_LABEL, FORM_LABEL, brandOf, refOf } from '../../data/catalog';
import { useStore } from '../../store/store';
import { CATEGORIES_FOR, TYPE_LABEL } from '../ProjectTypes';
import { mapRef } from '../../lib/mapRef';
import CameraIcon, { FORM_NAME } from '../CameraIcon';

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

const lensText = (p: CameraProduct) =>
  p.lens.maxMm > p.lens.minMm ? `${p.lens.minMm}–${p.lens.maxMm} mm` : `${p.lens.minMm} mm`;

export const productSummary = (p: CameraProduct) =>
  [p.category === 'termica' ? `Térmica ${p.thermal?.w}×${p.thermal?.h}` : `${FORM_LABEL[p.form]} ${p.resolution.mp} MP`, lensText(p), p.irM ? `IR ${p.irM} m` : null]
    .filter(Boolean)
    .join(' · ');

export default function CatalogPanel({ project, readOnly }: { project: Project; readOnly: boolean }) {
  const allowed = CATEGORIES_FOR[project.type];
  const [q, setQ] = useState('');
  const [cats, setCats] = useState<Category[]>([]);
  const [lensF, setLensF] = useState<'all' | 'fija' | 'vari'>('all');
  const [mpF, setMpF] = useState<string>('');
  const [irF, setIrF] = useState<number>(0);
  const [formF, setFormF] = useState<CameraProduct['form'] | ''>('');
  const nFilters = (cats.length ? 1 : 0) + (lensF !== 'all' ? 1 : 0) + (mpF ? 1 : 0) + (irF ? 1 : 0) + (formF ? 1 : 0);
  const clearFilters = () => { setCats([]); setLensF('all'); setMpF(''); setIrF(0); setFormF(''); };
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
      .filter((p) => !qq || `${p.id} ${p.manufacturerRef ?? ''} ${p.brand} ${p.family ?? ''} ${p.description ?? ''}`.toLowerCase().includes(qq))
      // En proyectos LPR, primero las que leen matrículas
      .sort((a, b) => (lprFirst ? Number(isLpr(b)) - Number(isLpr(a)) : 0));
  }, [q, cats, lensF, mpF, irF, formF, allowed, project.type]);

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
      <div className="border-b p-4">
        <div className="mb-2 flex items-center justify-between">
          <span className="section-title">Catálogo CCTV</span>
          <span className="text-[11px] text-slate-500" title="El tipo de proyecto solo filtra">Tipo: {TYPE_LABEL[project.type]}</span>
        </div>
        <input className="input" placeholder="Referencia Visiotech o modelo" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="mt-3 flex flex-wrap gap-1.5">
          {CHIPS.filter((c) => allowed.includes(c.id)).map((c) => (
            <button
              key={c.id}
              className={cats.includes(c.id) ? 'chip-on' : 'chip'}
              onClick={() => setCats(cats.includes(c.id) ? cats.filter((x) => x !== c.id) : [...cats, c.id])}
            >
              {c.label}
            </button>
          ))}
        </div>
        <div className="mt-2 flex gap-1.5">
          {(['all', 'fija', 'vari'] as const).map((l) => (
            <button key={l} className={lensF === l ? 'chip-on' : 'chip'} onClick={() => setLensF(l)}>
              {l === 'all' ? 'Toda lente' : l === 'fija' ? 'Fija' : 'Varifocal'}
            </button>
          ))}
        </div>
        <div className="mt-2 grid grid-cols-2 gap-1.5">
          <select aria-label="Resolución" className="rounded-lg border border-slate-300 px-2 py-1 text-xs" value={mpF} onChange={(e) => setMpF(e.target.value)}>
            <option value="">Toda resolución</option>
            {Object.keys(MP_BUCKETS).map((k) => <option key={k} value={k}>{k}</option>)}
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
        <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
          <span>{filtered.length.toLocaleString('es-ES')} cámaras</span>
          {nFilters > 0 && <button className="font-semibold text-blue-700" onClick={clearFilters}>Quitar filtros ({nFilters})</button>}
        </div>
      </div>
      <div className="flex-1 overflow-y-auto p-3">
        {!readOnly && (
          <div className="mb-3 rounded-xl border border-dashed border-slate-300 p-2.5">
            <div className="text-sm font-semibold">Cámara genérica</div>
            <div className="mb-2 text-[11px] text-slate-500">Para una cámara fuera de catálogo: luego escribes sus datos.</div>
            <div className="flex gap-1.5">
              {(['visible', 'termica'] as const).map((k) => (
                <button
                  key={k}
                  draggable
                  onDragStart={(e) => { e.dataTransfer.setData('text/x-product', `GENERICA:${k}`); e.dataTransfer.effectAllowed = 'copy'; }}
                  onClick={() => placeId(`GENERICA:${k}`)}
                  className="chip cursor-grab"
                  title="Arrastra al mapa o pulsa para colocar en el centro"
                >
                  + {k === 'visible' ? 'Visible' : 'Térmica'}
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
                className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-sm ${isOpen ? 'bg-blue-50 font-semibold text-blue-800' : 'hover:bg-slate-50'}`}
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
                      className={`group flex items-center gap-2 rounded-xl border p-2.5 ${onMap.has(p.id) ? 'border-blue-600 bg-blue-50/40' : 'hover:border-slate-300'} ${readOnly ? '' : 'cursor-grab'}`}
                    >
                      <CameraIcon form={p.form} size={22} className="shrink-0 text-slate-500" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-semibold" title={p.id}>{refOf(p)}</div>
                        <div className="truncate text-[11px] font-medium text-slate-600">{p.brand}</div>
                        <div className="truncate text-xs text-slate-500">{CATEGORY_LABEL[p.category]} · {productSummary(p)}</div>
                        {p.description && <div className="truncate text-[10px] text-slate-400" title={p.description}>{p.description}</div>}
                        {!p.active && <span className="text-[10px] font-semibold text-amber-700">No activo en web</span>}
                        {!!p.specsPending?.length && <span className="text-[10px] font-semibold text-amber-600" title={`Pendiente: ${p.specsPending.join(', ')}`}>Datos estimados</span>}
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-0.5">
                        {p.lpr && <span className="rounded bg-sky-100 px-1.5 text-[10px] font-semibold text-sky-800" title="Según su ficha web lee matrículas">Lee matrículas</span>}
                        {!!p.channels?.length && <span className="rounded bg-teal-100 px-1.5 text-[10px] font-semibold text-teal-800" title="Graba varios canales">{p.channels.length + 1} CH</span>}
                      </div>
                      {onMap.has(p.id) && <span className="rounded bg-blue-100 px-1.5 text-[10px] font-semibold text-blue-800">En mapa</span>}
                      {!readOnly && (
                        <button onClick={() => place(p)} title="Colocar en el centro del mapa" className="grid h-7 w-7 place-items-center rounded-lg border text-slate-600 hover:bg-slate-100">+</button>
                      )}
                    </div>
                  ))}
                  {items.length > shown.length && (
                    <button className="w-full rounded-lg py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-50" onClick={() => setLimit({ ...limit, [b.name]: shown.length + PAGE })}>
                      Mostrar más ({items.length - shown.length})
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
        <div className="mt-2 px-2 text-sm font-semibold text-purple-700" title="Fase 2">▸ Analíticas · Davantis, VCA… <span className="text-[10px] font-normal">(fase 2)</span></div>
      </div>
      <div className="border-t p-3 text-xs text-slate-500">Arrastra al mapa o pulsa <b>+</b> para colocar en el centro. <kbd>Supr</kbd> borra la selección.</div>
    </div>
  );
}
