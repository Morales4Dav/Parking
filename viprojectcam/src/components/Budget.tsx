import { useStore, useCurrentUser, useOpenProject, canEdit } from '../store/store';
import { BUDGET_CATEGORIES, budgetLines, recordingChannels } from '../lib/budget';
import { exportBudgetXlsx } from '../lib/excel';
import AppHeader, { ProjectSteps } from './AppHeader';
import CameraIcon from './CameraIcon';
import ProductThumb from './ProductThumb';
import { CATALOG, refOf } from '../data/catalog';
import { CODECS, DEFAULT_CODEC, DEFAULT_DAYS, recommendNvr, recordingNeeds } from '../lib/recording';
import type { Codec } from '../types';

export default function Budget() {
  const project = useOpenProject()!;
  const user = useCurrentUser();
  const { setView, updateProject } = useStore.getState();
  const editable = canEdit(project, user);
  const lines = budgetLines(project);
  const ch = recordingChannels(project);

  const setUnits = (key: string, units: number) =>
    updateProject(project.id, (p) => ({ budgetUnits: { ...(p.budgetUnits ?? {}), [key]: Math.max(0, units) } }));

  const licences = lines.filter((l) => l.category === 'Analítica').reduce((n, l) => n + l.units, 0);
  const report = () => { setView('editor'); setTimeout(() => window.dispatchEvent(new Event('vpc:informe')), 600); };

  return (
    <div className="flex h-full flex-col">
      <AppHeader
        right={
          <>
            <button className="btn-ghost" onClick={report}>Informe PDF</button>
            <button className="btn-primary" onClick={() => exportBudgetXlsx(project)}>⬇ Descargar Excel</button>
          </>
        }
      >
        <div className="min-w-0 border-l border-vt-line pl-5">
          <div className="truncate text-xs text-[#9a9a9a]">Proyectos / {project.client || 'Sin cliente'}</div>
          <div className="truncate font-title text-[18px] font-semibold text-vt-ink">{project.name}</div>
        </div>
        <ProjectSteps active="material" materialCount={lines.length} onReport={report} />
      </AppHeader>
      <main className="flex-1 overflow-auto">
        <div className="mx-auto flex w-full max-w-[1400px] gap-6 px-8 py-6">
          <div className="min-w-0 flex-1">
            <h1 className="font-title text-[32px] font-normal text-vt-ink">Listado de material</h1>
            <p className="text-sm text-vt-mute">Se genera solo desde el plano. Las unidades se pueden ajustar.</p>
            <div className="card mt-5 overflow-hidden">
              <div className="grid grid-cols-[64px_1fr_150px_150px] border-b border-vt-line px-5 py-3 text-[12px] font-bold uppercase tracking-wide text-[#8a8a8a]">
                <span /><span>Producto</span><span>En el plano</span><span className="text-right">Uds.</span>
              </div>
              {BUDGET_CATEGORIES.map((cat) => {
                const ls = lines.filter((l) => l.category === cat);
                if (!ls.length) return null;
                return (
                  <div key={cat}>
                    <div className="border-b border-vt-line bg-[#fafafa] px-5 py-2.5 font-title text-[13px] font-bold uppercase tracking-wider text-vt-red">{cat}</div>
                    {ls.map((l) => (
                      <div key={l.key} className="grid grid-cols-[64px_1fr_150px_150px] items-center border-b border-[#f0f0f0] px-5 py-3">
                        {(() => {
                          const prod = l.form ? CATALOG.find((x) => refOf(x) === l.reference) : undefined;
                          return prod ? <ProductThumb p={prod} size={44} /> : (
                            <span className="grid h-11 w-11 place-items-center rounded-md bg-[#f1f1f1] text-vt-ink">
                              {l.form ? <CameraIcon form={l.form} size={22} /> : <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="4" y="4" width="16" height="16" rx="2" /><path d="M9 9h6v6H9z" /></svg>}
                            </span>
                          );
                        })()}
                        <div className="min-w-0">
                          <div className="font-title text-[16px] font-semibold text-vt-ink">{l.reference}</div>
                          <div className="text-[12.5px] text-[#8a8a8a]">{l.description}</div>
                        </div>
                        <div>{l.cameras.length ? <span className="badge bg-[#efefef] text-[#555]">{l.cameras.join(', ')}</span> : '—'}</div>
                        <div className="flex items-center justify-end gap-1.5">
                          {l.units !== l.computedUnits && (
                            <button className="mr-1 text-[12px] text-vt-red" disabled={!editable} onClick={() => setUnits(l.key, l.computedUnits)} title="Volver al valor calculado">↺</button>
                          )}
                          <button className="grid h-7 w-7 place-items-center rounded border border-slate-300 disabled:opacity-40" disabled={!editable} onClick={() => setUnits(l.key, l.units - 1)}>−</button>
                          <b className="w-7 text-center">{l.units}</b>
                          <button className="grid h-7 w-7 place-items-center rounded border border-slate-300 disabled:opacity-40" disabled={!editable} onClick={() => setUnits(l.key, l.units + 1)}>+</button>
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })}
              {lines.length === 0 && <div className="p-10 text-center text-vt-mute">Sin dispositivos en el plano.</div>}
            </div>
          </div>
          <div className="mt-[86px] flex w-[340px] shrink-0 flex-col gap-4">
            <div className="card border-l-4 border-vt-red px-5 py-4">
              <h2 className="font-title text-[20px] font-semibold text-vt-ink">Resumen</h2>
              <div className="mt-3 grid gap-2 text-sm">
                <div className="flex justify-between"><span>Cámaras</span><b>{ch.cams}</b></div>
                <div className="flex justify-between" title="Lo que tiene que admitir el grabador"><span>Canales de grabación</span><b>{ch.total}</b></div>
                {ch.extra > 0 && <div className="text-[11.5px] text-[#8a8a8a]">{ch.extra === 1 ? 'Incluye 1 canal extra de cámaras de 2 canales (tándem, bi-espectro, doble lente).' : `Incluye ${ch.extra} canales extra de cámaras de 2 canales (tándem, bi-espectro, doble lente).`}</div>}
                <div className="flex justify-between"><span>Licencias de analítica</span><b>{licences}</b></div>
              </div>
            </div>
            <div className="card px-5 py-4 text-sm text-vt-mute">
              <h2 className="font-title text-[17px] font-semibold text-vt-ink">Precios</h2>
              <p className="mt-1">Se activarán cuando conectemos la tarifa diaria de Visiotech (PVD / PVI según el cliente).</p>
            </div>
            <RecorderCard />
          </div>
        </div>
      </main>
    </div>
  );
}

/** Grabador recomendado (misma marca que las cámaras) y discos para los días de grabación. */
function RecorderCard() {
  const project = useOpenProject()!;
  const user = useCurrentUser();
  const editable = canEdit(project, user);
  const { updateProject } = useStore.getState();
  const days = project.recording?.days ?? DEFAULT_DAYS;
  const codec = project.recording?.codec ?? DEFAULT_CODEC;
  const set = (r: { days?: number; codec?: Codec }) => updateProject(project.id, (p) => ({ recording: { ...(p.recording ?? {}), ...r } }));
  const picks = recordingNeeds(project, codec).map((n) => recommendNvr(n, days));
  const fmt = (v: number, d = 1) => v.toLocaleString('es-ES', { maximumFractionDigits: d });
  return (
    <div className="card px-5 py-4 text-sm">
      <h2 className="font-title text-[17px] font-semibold text-vt-ink">Grabador y discos</h2>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <label className="text-[12px] text-vt-mute">Días de grabación
          <input type="number" min={1} max={365} className="input mt-0.5" disabled={!editable} value={days} onChange={(e) => set({ days: Math.max(1, Math.min(365, Number(e.target.value) || DEFAULT_DAYS)) })} />
        </label>
        <label className="text-[12px] text-vt-mute">Códec
          <select className="input mt-0.5" disabled={!editable} value={codec} onChange={(e) => set({ codec: e.target.value as Codec })}>
            {CODECS.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
      </div>
      {!picks.length && <p className="mt-3 text-vt-mute">Coloca cámaras en el plano para calcularlo.</p>}
      {picks.map((k) => (
        <div key={k.need.brand} className="mt-3 border-t border-vt-line pt-3">
          <div className="text-[12px] text-vt-mute">{k.need.brand} · <span>{k.need.channels === 1 ? '1 canal' : `${k.need.channels} canales`}</span> · {fmt(k.need.mbps)} Mbps · {k.need.cams.join(', ')}</div>
          {k.nvr ? (
            <>
              <div className="mt-1 font-title text-[16px] font-semibold text-vt-ink">{k.nvr.id}</div>
              <div className="text-[12px] text-[#8a8a8a]"><span>{`${k.nvr.channels} canales`}</span>{k.nvr.inMbps ? <span>{` · ${k.nvr.inMbps} Mbps de entrada`}</span> : ''} · <span>{(k.nvr.hdd ?? 1) === 1 ? '1 bahía' : `${k.nvr.hdd} bahías`}</span>{k.nvr.hddMaxTB ? <span>{` de hasta ${k.nvr.hddMaxTB} TB`}</span> : ''}{k.nvr.poe ? ` · ${k.nvr.poe} PoE` : ''}</div>
              <div className="mt-1.5 flex justify-between"><span>Disco para {days} días</span><b>{fmt(k.storageTB)} TB → {k.disks!.n} × {k.disks!.sizeTB} TB</b></div>
            </>
          ) : (
            <div className="mt-1 flex justify-between"><span>Disco para {days} días</span><b>{fmt(k.storageTB)} TB</b></div>
          )}
          {k.note && <div className="mt-1.5 rounded bg-amber-50 px-2 py-1 text-[11.5px] text-amber-800">{k.note}</div>}
        </div>
      ))}
      <p className="mt-3 text-[11px] leading-snug text-[#8a8a8a]">
        El más pequeño de la misma marca que cumple canales, ancho de banda y disco (sin precios todavía). Estimación con grabación continua 24 h a 25 fps y actividad media; con detección de movimiento o escenas tranquilas ocupa menos.
      </p>
    </div>
  );
}
