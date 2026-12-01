import { useState } from 'react';
import type { BaseLayer } from '../../types';
import { useStore, useCurrentUser, useOpenProject, canEdit } from '../../store/store';
import Logo from '../Logo';
import { SERVER_MODE } from '../../api';
import { FeedbackButton } from '../Feedback';
import UserMenu from '../UserMenu';
import ShareModal from '../ShareModal';
import CatalogPanel from './CatalogPanel';
import MapView from './MapView';
import Toolbar from './Toolbar';
import RightPanel from './RightPanel';
import ExportMenu from './ExportMenu';
import { budgetLines } from '../../lib/budget';

const BASES: { id: BaseLayer; label: string }[] = [
  { id: 'mapa', label: 'Mapa' },
  { id: 'satelite', label: 'Satélite' },
  { id: 'plano', label: 'Plano' },
  { id: 'blanco', label: 'En blanco' },
];

export default function Editor() {
  const project = useOpenProject()!;
  const user = useCurrentUser();
  const { openProject, updateProject, setView } = useStore.getState();
  const [sharing, setSharing] = useState(false);
  const readOnly = !canEdit(project, user);
  const saveState = useStore((s) => s.saveState);
  const saveLabel = !SERVER_MODE ? 'guardado automáticamente' : saveState === 'guardando' ? 'guardando…' : saveState === 'error' ? '⚠ sin guardar' : 'guardado en el servidor';
  const floor = project.floors[0];
  const budgetCount = budgetLines(project).filter((l) => l.category === 'Cámaras').length;

  return (
    <div className="flex h-full flex-col">
      <header className="flex h-14 shrink-0 items-center gap-4 bg-navy px-4 text-white">
        <button onClick={() => openProject(null)} title="Volver a proyectos"><Logo /></button>
        <div className="h-8 border-l border-white/20" />
        <div className="min-w-0">
          <input
            className="w-72 bg-transparent font-semibold outline-none"
            value={project.name}
            disabled={readOnly}
            onChange={(e) => updateProject(project.id, { name: e.target.value })}
          />
          <div className="truncate text-xs text-slate-300">
            {project.client ? `${project.client} · ` : ''}{project.address ?? (project.base === 'plano' ? 'Solo plano' : 'Sin dirección')} · {saveLabel}
            {readOnly && <span className="ml-2 rounded bg-amber-400 px-1.5 text-[10px] font-bold text-navy">SOLO LECTURA</span>}
          </div>
        </div>
        <div className="mx-auto flex rounded-lg bg-white/10 p-1 text-sm">
          {BASES.filter((b) => project.base === 'mapa' || b.id === 'plano' || b.id === 'blanco').map((b) => (
            <button
              key={b.id}
              disabled={readOnly}
              onClick={() => updateProject(project.id, { baseLayer: b.id })}
              className={`rounded-md px-3 py-1 font-medium ${project.baseLayer === b.id ? 'bg-white text-navy' : 'text-slate-200'}`}
            >
              {b.label}
            </button>
          ))}
        </div>
        <button className="btn-dark" onClick={() => setSharing(true)}>Compartir</button>
        <button className="btn-dark" onClick={() => setView('presupuesto')}>
          Presupuesto <span className="rounded-full bg-orange-500 px-1.5 text-xs text-navy">{budgetCount}</span>
        </button>
        <FeedbackButton />
        <ExportMenu project={project} />
        <UserMenu />
      </header>
      <div className="flex min-h-0 flex-1">
        <aside className="w-[300px] shrink-0 overflow-hidden border-r bg-white">
          <CatalogPanel project={project} readOnly={readOnly} />
        </aside>
        <main className="relative min-w-0 flex-1">
          <MapView key={project.id} project={project} floor={floor} readOnly={readOnly} />
          <Toolbar readOnly={readOnly} />
        </main>
        <aside className="w-[360px] shrink-0 overflow-y-auto border-l bg-white">
          <RightPanel project={project} floor={floor} readOnly={readOnly} />
        </aside>
      </div>
      {sharing && <ShareModal project={project} onClose={() => setSharing(false)} />}
    </div>
  );
}
