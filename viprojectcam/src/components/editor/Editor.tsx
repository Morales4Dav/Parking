import { useEffect, useState } from 'react';
import { planThumb } from '../../lib/planThumb';
import { useStore, useCurrentUser, useOpenProject, canEdit } from '../../store/store';
import AppHeader, { ProjectSteps } from '../AppHeader';
import { TYPE_LABEL } from '../ProjectTypes';
import { SERVER_MODE } from '../../api';
import ShareModal from '../ShareModal';
import CatalogPanel from './CatalogPanel';
import MapView from './MapView';
import Toolbar from './Toolbar';
import RightPanel from './RightPanel';
import ExportMenu from './ExportMenu';
import { budgetLines } from '../../lib/budget';

export default function Editor() {
  const project = useOpenProject()!;
  const user = useCurrentUser();
  const { openProject, updateProject } = useStore.getState();
  const [sharing, setSharing] = useState(false);
  const readOnly = !canEdit(project, user);
  const saveState = useStore((s) => s.saveState);
  const saveLabel = !SERVER_MODE ? 'Guardado' : saveState === 'guardando' ? 'Guardando…' : saveState === 'error' ? 'Sin guardar' : 'Guardado';
  const floor = project.floors[0];
  const budgetCount = budgetLines(project).length;

  // Miniatura del plano para la tarjeta del proyecto (proyectos sobre plano del cliente)
  const ov = floor.overlays[0];
  const thumbKey = ov ? `${ov.id}:${ov.imageUrl.length}` : undefined;
  useEffect(() => {
    if (readOnly || project.base === 'mapa' || !ov || project.thumbKey === thumbKey) return;
    let alive = true;
    planThumb(ov.imageUrl).then((t) => { if (alive && t) updateProject(project.id, { thumb: t, thumbKey }); });
    return () => { alive = false; };
  }, [thumbKey, project.base]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="flex h-full flex-col">
      <AppHeader
        right={
          <>
            <span className={`text-[13px] ${saveState === 'error' ? 'text-red-600' : 'text-emerald-700'}`}>● {saveLabel}</span>
            <button className="btn-ghost" onClick={() => setSharing(true)}>Compartir</button>
            <ExportMenu project={project} />
          </>
        }
      >
        <div className="min-w-0 border-l border-vt-line pl-5">
          <div className="truncate text-xs text-[#9a9a9a]">
            <button className="hover:text-vt-red" onClick={() => openProject(null)}>Proyectos</button>
            {' / '}{project.client || 'Sin cliente'}{project.address ? ` · ${project.address}` : ''}
          </div>
          <div className="flex items-center gap-2">
            <input
              className="w-64 bg-transparent font-title text-[18px] font-semibold text-vt-ink outline-none focus:border-b focus:border-vt-red"
              value={project.name}
              disabled={readOnly}
              onChange={(e) => updateProject(project.id, { name: e.target.value })}
              title="Nombre del proyecto (clic para cambiarlo)"
            />
            <span className="badge bg-[#efefef] text-[#555]">{TYPE_LABEL[project.type === 'cctv' ? 'generico' : project.type]}</span>
            {readOnly && <span className="badge bg-amber-100 text-amber-800">Solo lectura</span>}
          </div>
        </div>
        <ProjectSteps active="plano" materialCount={budgetCount} onReport={() => window.dispatchEvent(new Event('vpc:informe'))} />
      </AppHeader>
      <div className="flex min-h-0 flex-1">
        <aside className="w-[330px] shrink-0 overflow-hidden border-r border-vt-line bg-white">
          <CatalogPanel project={project} readOnly={readOnly} />
        </aside>
        <main className="relative min-w-0 flex-1">
          <MapView key={project.id} project={project} floor={floor} readOnly={readOnly} />
          <Toolbar readOnly={readOnly} />
        </main>
        <aside className="w-[390px] shrink-0 overflow-y-auto border-l border-vt-line bg-vt-bg">
          <RightPanel project={project} floor={floor} readOnly={readOnly} />
        </aside>
      </div>
      {sharing && <ShareModal project={project} onClose={() => setSharing(false)} />}
    </div>
  );
}
