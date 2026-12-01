import { useEffect, useState } from 'react';
import { SERVER_MODE } from '../api';
import { loadDirectory } from '../sync';
import type { Project, Share } from '../types';
import { TEAMS, USERS, ROLE_LABEL, initials } from '../data/users';
import { useStore, useCurrentUser } from '../store/store';

export default function ShareModal({ project, onClose }: { project: Project; onClose: () => void }) {
  const user = useCurrentUser();
  const update = useStore((s) => s.updateProject);
  const isOwner = user?.id === project.ownerId;
  const owner = USERS.find((u) => u.id === project.ownerId);
  const [target, setTarget] = useState('');
  const [perm, setPerm] = useState<Share['permission']>('ver');
  // En el servidor: refrescar el directorio para ver a quien se haya registrado después
  const [, setTick] = useState(0);
  useEffect(() => { if (SERVER_MODE) loadDirectory().then(() => setTick((t) => t + 1)).catch(() => {}); }, []);

  const setShares = (shares: Share[]) => update(project.id, { shares });
  const add = () => {
    if (!target) return;
    const [kind, id] = target.split(':');
    const s: Share = kind === 'u' ? { userId: id, permission: perm } : { teamId: id, permission: perm };
    setShares([...project.shares.filter((x) => (kind === 'u' ? x.userId !== id : x.teamId !== id)), s]);
    setTarget('');
  };
  const nameOf = (s: Share) =>
    s.userId ? USERS.find((u) => u.id === s.userId)?.name ?? s.userId : `Equipo · ${TEAMS.find((t) => t.id === s.teamId)?.name ?? s.teamId}`;

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/50" onClick={onClose}>
      <div className="w-[560px] rounded-2xl bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex justify-between">
          <h2 className="text-xl font-bold">Compartir «{project.name}»</h2>
          <button onClick={onClose} className="text-xl text-slate-400">×</button>
        </div>
        <p className="mb-4 text-sm text-slate-500">Solo el propietario decide con quién comparte y con qué permiso. El administrador ve todos los proyectos.</p>

        {isOwner && (
          <div className="mb-4 flex gap-2">
            <select className="input" value={target} onChange={(e) => setTarget(e.target.value)}>
              <option value="">Elegir usuario o equipo…</option>
              <optgroup label="Usuarios">
                {USERS.filter((u) => u.id !== project.ownerId).map((u) => (
                  <option key={u.id} value={`u:${u.id}`}>{u.name} · {ROLE_LABEL[u.role]}</option>
                ))}
              </optgroup>
              <optgroup label="Equipos">
                {TEAMS.map((t) => <option key={t.id} value={`t:${t.id}`}>{t.name}</option>)}
              </optgroup>
            </select>
            <select className="input w-36" value={perm} onChange={(e) => setPerm(e.target.value as Share['permission'])}>
              <option value="ver">Ver</option>
              <option value="editar">Editar</option>
            </select>
            <button className="btn-primary" onClick={add} disabled={!target}>Añadir</button>
          </div>
        )}

        <ul className="divide-y rounded-xl border">
          <li className="flex items-center gap-3 p-3">
            <span className="grid h-8 w-8 place-items-center rounded-full bg-orange-500 text-xs font-bold">{initials(owner?.name ?? '?')}</span>
            <span className="flex-1 text-sm font-semibold">{owner?.name}</span>
            <span className="text-xs text-slate-500">Propietario</span>
          </li>
          {project.shares.map((s, i) => (
            <li key={i} className="flex items-center gap-3 p-3">
              <span className="grid h-8 w-8 place-items-center rounded-full bg-slate-200 text-xs font-bold">{s.teamId ? 'EQ' : initials(nameOf(s))}</span>
              <span className="flex-1 text-sm">{nameOf(s)}</span>
              {isOwner ? (
                <>
                  <select
                    className="rounded border px-2 py-1 text-xs"
                    value={s.permission}
                    onChange={(e) => setShares(project.shares.map((x, j) => (j === i ? { ...x, permission: e.target.value as Share['permission'] } : x)))}
                  >
                    <option value="ver">Ver</option>
                    <option value="editar">Editar</option>
                  </select>
                  <button className="text-xs text-red-600" onClick={() => setShares(project.shares.filter((_, j) => j !== i))}>Quitar</button>
                </>
              ) : (
                <span className="text-xs text-slate-500">{s.permission === 'ver' ? 'Ver' : 'Editar'}</span>
              )}
            </li>
          ))}
        </ul>

        <div className="mt-4 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
          <b>Enlace de solo lectura para el cliente</b> (sin precios, caduca): disponible en fase 2 con backend.
        </div>
      </div>
    </div>
  );
}
