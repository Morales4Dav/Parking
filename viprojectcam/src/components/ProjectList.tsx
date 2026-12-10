import { useRef, useState } from 'react';
import { useStore, useCurrentUser, permissionFor } from '../store/store';
import { USERS } from '../data/users';
import AppHeader from './AppHeader';
import SatThumb from './SatThumb';
import { SERVER_MODE } from '../api';
import { ensureFull, loadProjects, openProjectFromServer } from '../sync';
import type { Project } from '../types';
import NewProjectModal from './NewProjectModal';
import { TYPE_LABEL } from './ProjectTypes';
import { exportProjectJson, readProjectJson } from '../lib/projectFile';

const PERM_LABEL = { propietario: 'Propietario', editar: 'Puede editar', ver: 'Solo ver' };

export default function ProjectList() {
  const user = useCurrentUser();
  const projects = useStore((s) => s.projects);
  const { openProject, deleteProject, duplicateProject, importProject, showToast } = useStore.getState();
  const [creating, setCreating] = useState(false);
  const open = (id: string) => (SERVER_MODE ? openProjectFromServer(id) : openProject(id));
  const [q, setQ] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const [filter, setFilter] = useState<'todos' | 'mios' | 'compartidos' | 'perimetral' | 'lpr'>('todos');
  const all = projects.map((p) => ({ p, perm: permissionFor(p, user) })).filter((x) => x.perm);
  const visible = all
    .filter((x) => `${x.p.name} ${x.p.client ?? ''} ${x.p.address ?? ''}`.toLowerCase().includes(q.toLowerCase()))
    .filter(({ p, perm }) =>
      filter === 'todos' ? true
      : filter === 'mios' ? perm === 'propietario'
      : filter === 'compartidos' ? perm !== 'propietario'
      : p.type === filter);
  const shared = all.filter((x) => x.perm !== 'propietario').length;
  const navCls = (on: boolean) => `flex h-16 items-center border-b-[3px] font-title text-[16px] font-semibold ${on ? 'border-vt-red text-vt-red' : 'border-transparent text-vt-ink hover:text-vt-red'}`;

  return (
    <div className="flex h-full flex-col">
      <AppHeader>
        <div className="flex h-10 w-[380px] items-center gap-2 rounded-lg bg-[#f1f1f1] px-3 text-sm">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#8a8a8a" strokeWidth="2.2"><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg>
          <input className="flex-1 bg-transparent outline-none placeholder:text-[#8a8a8a]" placeholder="Buscar proyecto, cliente o dirección…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <nav className="flex gap-6">
          <span className={navCls(true)}>Proyectos</span>
          {SERVER_MODE && user?.role === 'admin' && <button className={navCls(false)} onClick={() => useStore.getState().setView('admin')}>Administración</button>}
          {SERVER_MODE && <button className={navCls(false)} onClick={() => useStore.getState().setView('feedback')}>Mis comentarios</button>}
        </nav>
      </AppHeader>

      <main className="flex-1 overflow-auto">
        <div className="mx-auto w-full max-w-[1400px] px-8 pb-10">
          <div className="pt-4 text-[13px] text-vt-ink">Inicio <span className="mx-1.5 text-[#9a9a9a]">/</span> Proyectos</div>
          <div className="mt-3 flex flex-wrap items-end gap-3">
            <div>
              <h1 className="font-title text-[32px] font-normal leading-tight text-vt-ink">{user?.role === 'admin' && SERVER_MODE ? 'Proyectos' : 'Mis proyectos'}</h1>
              <p className="text-sm text-vt-mute">
                <span>{all.length === 1 ? '1 proyecto' : `${all.length} proyectos`}</span>{shared ? <span>{shared === 1 ? ' · 1 compartido contigo' : ` · ${shared} compartidos contigo`}</span> : ''}
                {user?.role === 'admin' && SERVER_MODE ? ' · como administrador ves todos' : ''}
              </p>
            </div>
            <div className="ml-auto flex flex-wrap items-center gap-2">
              {([['todos', 'Todos'], ['mios', 'Míos'], ['compartidos', 'Compartidos'], ['perimetral', 'Perimetral'], ['lpr', 'LPR']] as const).map(([k, l]) => (
                <button key={k} className={filter === k ? 'chip-on' : 'chip'} onClick={() => setFilter(k)}>{l}</button>
              ))}
              {SERVER_MODE && <button className="btn-ghost ml-2" onClick={() => loadProjects().catch((e) => showToast(e.message))} title="Ver los últimos cambios de otros usuarios">Actualizar</button>}
              <button className="btn-ghost" onClick={() => fileRef.current?.click()}>Importar</button>
              <input
                ref={fileRef}
                type="file"
                accept=".json,application/json"
                hidden
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (!f) return;
                  try {
                    importProject(await readProjectJson(f));
                    showToast('Proyecto importado');
                  } catch (err) {
                    showToast((err as Error).message);
                  }
                }}
              />
              <button className="btn-primary" onClick={() => setCreating(true)}>＋ Nuevo proyecto</button>
            </div>
          </div>

          {visible.length === 0 ? (
            <div className="mt-6 rounded-md border-2 border-dashed border-slate-300 p-16 text-center text-vt-mute">
              {all.length === 0 ? <>No hay proyectos todavía. Crea el primero con <b>Nuevo proyecto</b>.</> : 'Ningún proyecto con ese filtro.'}
            </div>
          ) : (
            <div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
              {visible.map(({ p, perm }) => {
                const cams = (p as Project & { cameraCount?: number }).cameraCount ?? p.floors.reduce((n, f) => n + f.devices.length, 0);
                const owner = USERS.find((u) => u.id === p.ownerId);
                const typeStyle = p.type === 'perimetral' ? 'bg-vt-soft text-vt-red2' : p.type === 'lpr' ? 'bg-sky-100 text-sky-800' : 'bg-white text-vt-ink';
                return (
                  <div key={p.id} className="card group flex flex-col overflow-hidden transition hover:shadow-md">
                    <button className="relative h-40 w-full" onClick={() => open(p.id)} title="Abrir">
                      {p.base === 'mapa' && p.center ? (
                        <SatThumb lat={p.center.lat} lng={p.center.lng} zoom={Math.min(18, Math.max(15, Math.round(p.center.zoom)))} className="absolute inset-0" />
                      ) : p.thumb || p.floors?.[0]?.overlays?.[0]?.imageUrl ? (
                        <div className="absolute inset-0 bg-white">
                          <img src={p.thumb ?? p.floors[0].overlays[0].imageUrl} alt="" className="h-full w-full object-contain" draggable={false} />
                        </div>
                      ) : (
                        <div className="absolute inset-0 grid place-items-center bg-[repeating-linear-gradient(0deg,#eef0f2_0_23px,#dfe3e8_23px_24px),repeating-linear-gradient(90deg,transparent_0_23px,#dfe3e8_23px_24px)] text-sm font-semibold text-vt-mute">Plano del cliente</div>
                      )}
                      <span className={`badge absolute left-3 top-3 shadow ${typeStyle}`}>{TYPE_LABEL[p.type === 'cctv' ? 'generico' : p.type]}</span>
                      {perm !== 'propietario' && <span className={`badge absolute right-3 top-3 shadow ${perm === 'ver' ? 'bg-amber-100 text-amber-800' : 'bg-white text-vt-ink'}`}>Compartido · {PERM_LABEL[perm!].toLowerCase()}</span>}
                    </button>
                    <button className="flex-1 px-4 pt-3 text-left" onClick={() => open(p.id)}>
                      <div className="font-title text-[18px] font-semibold leading-snug text-vt-ink">{p.name}</div>
                      <div className="truncate text-[13px] text-[#8a8a8a]">{p.client || 'Sin cliente'}{p.address ? ` · ${p.address}` : ''}</div>
                      <div className="mt-3 flex items-center justify-between text-[12.5px] text-vt-ink">
                        <span><span>{cams === 1 ? '1 cámara' : `${cams} cámaras`}</span>{owner && perm !== 'propietario' ? ` · de ${owner.name}` : ''}</span>
                        <span className="text-[#9a9a9a]">{new Date(p.updatedAt).toLocaleDateString('es-ES')}</span>
                      </div>
                    </button>
                    <div className="mt-3 flex gap-3 border-t border-vt-line px-4 py-2.5 text-xs">
                      <button className="link" onClick={() => open(p.id)}>Abrir</button>
                      <button className="text-vt-mute hover:text-vt-ink" onClick={async () => { if (!SERVER_MODE || (await ensureFull(p.id))) duplicateProject(p.id); }}>Duplicar</button>
                      <button className="text-vt-mute hover:text-vt-ink" onClick={async () => { const full = SERVER_MODE ? await ensureFull(p.id) : p; if (full) exportProjectJson(full); }}>Exportar</button>
                      {perm === 'propietario' && (
                        <button className="ml-auto text-vt-mute hover:text-vt-red" onClick={() => confirm(`¿Eliminar «${p.name}»?`) && deleteProject(p.id)}>Eliminar</button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </main>
      {creating && <NewProjectModal onClose={() => setCreating(false)} />}
    </div>
  );
}
