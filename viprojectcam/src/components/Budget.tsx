import { useState } from 'react';
import { useStore, useCurrentUser, useOpenProject, canEdit } from '../store/store';
import { BUDGET_CATEGORIES, budgetLines, recordingChannels } from '../lib/budget';
import { exportBudgetXlsx } from '../lib/excel';
import Logo from './Logo';
import UserMenu from './UserMenu';
import CameraIcon from './CameraIcon';
import { FeedbackButton } from './Feedback';

export default function Budget() {
  const project = useOpenProject()!;
  const user = useCurrentUser();
  const { setView, updateProject, showToast } = useStore.getState();
  const editable = canEdit(project, user);
  const lines = budgetLines(project);
  const ch = recordingChannels(project);
  const [prices, setPrices] = useState(false);

  const setUnits = (key: string, units: number) =>
    updateProject(project.id, (p) => ({ budgetUnits: { ...(p.budgetUnits ?? {}), [key]: Math.max(0, units) } }));

  return (
    <div className="flex h-full flex-col">
      <header className="flex h-14 shrink-0 items-center gap-4 bg-navy px-4 text-white">
        <Logo />
        <div className="h-8 border-l border-white/20" />
        <div>
          <div className="font-semibold">{project.name}</div>
          <div className="text-xs text-slate-300">Presupuesto · generado desde el plano</div>
        </div>
        <div className="ml-auto flex gap-2">
          <button className="btn-dark" onClick={() => setView('editor')}>Volver al mapa</button>
          <button className="btn-dark" onClick={() => exportBudgetXlsx(project)}>Descargar Excel</button>
          <button className="btn-primary" onClick={() => { setView('editor'); showToast('El informe PDF se genera desde Exportar en el editor'); }}>Informe PDF</button>
        </div>
        <FeedbackButton />
        <UserMenu />
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 overflow-auto p-8">
        <div className="mb-4 flex items-end justify-between">
          <div>
            <h1 className="text-2xl font-bold">Listado de material</h1>
            <p className="text-sm text-slate-500">Se actualiza solo al mover, añadir o quitar dispositivos en el plano.</p>
          </div>
          <label className="flex items-center gap-2 text-sm font-semibold">
            <input type="checkbox" checked={prices} onChange={() => { setPrices(!prices); showToast('Precios aún no disponibles'); }} disabled /> Mostrar precios
          </label>
        </div>
        <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Precios desactivados: se activarán cuando conectemos la tarifa diaria de Visiotech (PVD / PVI según el cliente).
        </div>
        {ch.cams > 0 && (
          <div className="mb-4 rounded-xl border bg-white px-4 py-3 text-sm">
            <b>Canales de grabación: {ch.total}</b>
            <span className="text-slate-500"> · {ch.cams} cámaras{ch.extra ? ` + ${ch.extra} canales extra de cámaras de 2 canales (tándem, bi-espectro, doble lente)` : ''}. Es lo que tiene que admitir el grabador.</span>
          </div>
        )}
        <div className="overflow-hidden rounded-2xl border bg-white">
          <table className="w-full text-sm">
            <thead className="border-b bg-slate-50 text-left text-slate-600">
              <tr><th className="px-5 py-3">Referencia</th><th>En plano</th><th>Origen</th><th className="px-5 text-right">Uds.</th></tr>
            </thead>
            {BUDGET_CATEGORIES.map((cat) => {
              const ls = lines.filter((l) => l.category === cat);
              if (!ls.length) return null;
              return (
                <tbody key={cat} className="border-b">
                  <tr><td colSpan={4} className="px-5 pt-4 text-xs font-bold uppercase tracking-wider text-slate-500">{cat}</td></tr>
                  {ls.map((l) => (
                    <tr key={l.key}>
                      <td className="px-5 py-2">
                        <span className="flex items-center gap-2">
                          {l.form && <CameraIcon form={l.form} size={20} className="text-slate-500" />}
                          <b>{l.reference}</b>
                        </span>
                        <div className="text-xs text-slate-500">{l.description}</div>
                      </td>
                      <td>{l.cameras.length ? <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs font-semibold">{l.cameras.join(', ')}</span> : '—'}</td>
                      <td><span className="rounded bg-blue-100 px-2 py-0.5 text-xs font-semibold text-blue-800">{l.origin}</span></td>
                      <td className="px-5 text-right">
                        <div className="inline-flex items-center gap-2 rounded-lg border px-2 py-1">
                          <button disabled={!editable} onClick={() => setUnits(l.key, l.units - 1)}>−</button>
                          <b className="w-6 text-center">{l.units}</b>
                          <button disabled={!editable} onClick={() => setUnits(l.key, l.units + 1)}>+</button>
                        </div>
                        {l.units !== l.computedUnits && (
                          <button className="ml-2 text-[11px] text-blue-700" disabled={!editable} onClick={() => setUnits(l.key, l.computedUnits)} title="Volver al valor calculado">↺</button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              );
            })}
          </table>
          {lines.length === 0 && <div className="p-10 text-center text-slate-500">Sin dispositivos en el plano.</div>}
        </div>
      </main>
    </div>
  );
}

