import { useRef, useState } from 'react';
import { useStore, useCurrentUser, permissionFor } from '../store/store';
import { USERS } from '../data/users';
import Logo from './Logo';
import { BUILD_LABEL } from '../data/catalog';
import UserMenu from './UserMenu';
import NewProjectModal from './NewProjectModal';
import { TYPE_LABEL } from './ProjectTypes';
import { exportProjectJson, readProjectJson } from '../lib/projectFile';

const PERM_LABEL = { propietario: 'Propietario', editar: 'Puede editar', ver: 'Solo ver' };

export default function ProjectList() {
  const user = useCurrentUser();
  const projects = useStore((s) => s.projects);
  const { openProject, deleteProject, duplicateProject, importProject, showToast } = useStore.getState();
  const [creating, setCreating] = useState(false);
  const [q, setQ] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const visible = projects
    .map((p) => ({ p, perm: permissionFor(p, user) }))
    .filter((x) => x.perm && `${x.p.name} ${x.p.client ?? ''}`.toLowerCase().includes(q.toLowerCase()));

  return (
    <div className="flex h-full flex-col">
      <header className="flex h-14 items-center gap-8 bg-navy px-5">
        <Logo />
        <nav className="flex gap-6 text-sm text-slate-300">
          <span className="font-semibold text-white">Proyectos</span>
          <span title="Fase 2">Catálogo</span>
          {user?.role === 'admin' && <span title="Fase 2">Administración</span>}
        </nav>
        <span className="ml-auto text-xs text-slate-400">{BUILD_LABEL}</span>
        <UserMenu />
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 overflow-auto p-8">
        <div className="mb-6 flex items-center gap-3">
          <div>
            <h1 className="text-2xl font-bold">Proyectos</h1>
            <p className="text-sm text-slate-500">
              {user?.role === 'admin' ? 'Como administrador ves todos los proyectos.' : 'Tus proyectos y los compartidos contigo.'}
            </p>
          </div>
          <input className="input ml-auto w-64" placeholder="Buscar proyecto o cliente" value={q} onChange={(e) => setQ(e.target.value)} />
          <button className="btn-ghost" onClick={() => fileRef.current?.click()}>Importar JSON</button>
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
          <button className="btn-primary" onClick={() => setCreating(true)}>+ Nuevo proyecto</button>
        </div>

        {visible.length === 0 ? (
          <div className="rounded-2xl border-2 border-dashed border-slate-300 p-16 text-center text-slate-500">
            No hay proyectos todavía. Crea el primero con <b>Nuevo proyecto</b>.
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-4">
            {visible.map(({ p, perm }) => {
              const cams = p.floors.reduce((n, f) => n + f.devices.length, 0);
              const owner = USERS.find((u) => u.id === p.ownerId);
              return (
                <div key={p.id} className="flex flex-col rounded-2xl border bg-white p-5 shadow-sm">
                  <button className="text-left" onClick={() => openProject(p.id)}>
                    <div className="mb-1 flex gap-2 text-[11px] font-semibold">
                      <span className="rounded bg-slate-100 px-2 py-0.5">{TYPE_LABEL[p.type]}</span>
                      <span className="rounded bg-slate-100 px-2 py-0.5">{p.base === 'mapa' ? 'Mapa' : 'Plano'}</span>
                      <span className={`rounded px-2 py-0.5 ${perm === 'ver' ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'}`}>{PERM_LABEL[perm!]}</span>
                    </div>
                    <b className="block text-lg leading-tight">{p.name}</b>
                    <span className="text-sm text-slate-500">{p.client || 'Sin cliente'}</span>
                    <div className="mt-3 text-xs text-slate-500">
                      {cams} cámara{cams === 1 ? '' : 's'} · {owner?.name ?? '—'} · {new Date(p.updatedAt).toLocaleDateString('es-ES')}
                    </div>
                  </button>
                  <div className="mt-4 flex gap-2 border-t pt-3 text-xs">
                    <button className="font-semibold text-blue-700" onClick={() => openProject(p.id)}>Abrir</button>
                    <button className="text-slate-600" onClick={() => duplicateProject(p.id)}>Duplicar</button>
                    <button className="text-slate-600" onClick={() => exportProjectJson(p)}>Exportar JSON</button>
                    {perm === 'propietario' && (
                      <button
                        className="ml-auto text-red-600"
                        onClick={() => confirm(`¿Eliminar «${p.name}»?`) && deleteProject(p.id)}
                      >
                        Eliminar
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>
      {creating && <NewProjectModal onClose={() => setCreating(false)} />}
    </div>
  );
}
