import { useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import { useStore } from '../store/store';
import { ROLE_LABEL } from '../data/users';
import { loadDirectory } from '../sync';
import type { Team, User } from '../types';
import Logo from './Logo';
import UserMenu from './UserMenu';
import { FeedbackButton, KIND_LABEL, KIND_STYLE, STATUS_LABEL, STATUS_STYLE, type FeedbackItem } from './Feedback';
import { downloadBlob } from '../lib/projectFile';

const fmtDate = (s?: string) => (s ? new Date(s).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' }) : '—');

function Header({ title, subtitle }: { title: string; subtitle: string }) {
  const setView = useStore((s) => s.setView);
  return (
    <header className="flex h-14 shrink-0 items-center gap-4 bg-navy px-4 text-white">
      <button onClick={() => setView('proyectos')}><Logo /></button>
      <div className="h-8 border-l border-white/20" />
      <div>
        <div className="font-semibold">{title}</div>
        <div className="text-xs text-slate-300">{subtitle}</div>
      </div>
      <div className="ml-auto flex items-center gap-2">
        <button className="btn-dark" onClick={() => setView('proyectos')}>Volver a proyectos</button>
        <FeedbackButton />
        <UserMenu />
      </div>
    </header>
  );
}

/* ------------------------------ Mis comentarios ------------------------------ */

export function MyFeedbackPage() {
  const [items, setItems] = useState<FeedbackItem[] | null>(null);
  useEffect(() => { api<FeedbackItem[]>('GET', '/api/feedback').then(setItems).catch((e) => useStore.getState().showToast(e.message)); }, []);
  return (
    <div className="flex h-full flex-col">
      <Header title="Mis comentarios" subtitle="Errores y mejoras que has enviado" />
      <main className="mx-auto w-full max-w-4xl flex-1 overflow-auto p-8">
        {!items ? <p className="text-slate-500">Cargando…</p> : items.length === 0 ? (
          <div className="rounded-2xl border-2 border-dashed p-12 text-center text-slate-500">Aún no has enviado comentarios. Usa el botón <b>Feedback</b> de la barra superior.</div>
        ) : (
          <ul className="space-y-3">
            {items.map((f) => (
              <li key={f.id} className="rounded-xl border bg-white p-4">
                <div className="mb-1 flex flex-wrap items-center gap-2 text-xs">
                  <span className={`rounded px-2 py-0.5 font-semibold ${KIND_STYLE[f.kind]}`}>{KIND_LABEL[f.kind]}</span>
                  <span className={`rounded px-2 py-0.5 font-semibold ${STATUS_STYLE[f.status]}`}>{STATUS_LABEL[f.status]}</span>
                  <span className="text-slate-500">{fmtDate(f.createdAt)}{f.context.projectName ? ` · ${f.context.projectName}` : ''}</span>
                </div>
                <p className="whitespace-pre-wrap text-sm">{f.text}</p>
                {f.adminNote && <p className="mt-2 rounded-lg bg-slate-50 p-2 text-sm"><b>Respuesta:</b> {f.adminNote}</p>}
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}

/* ------------------------------ Administración ------------------------------ */

interface AdminUser extends User { active: boolean; createdAt: string; lastLoginAt?: string }

export function AdminPage() {
  const [tab, setTab] = useState<'feedback' | 'usuarios' | 'equipos'>('feedback');
  return (
    <div className="flex h-full flex-col">
      <Header title="Administración" subtitle="Usuarios, equipos y comentarios" />
      <div className="border-b bg-white px-8">
        <nav className="mx-auto flex max-w-6xl gap-6 text-sm font-semibold">
          {(['feedback', 'usuarios', 'equipos'] as const).map((t) => (
            <button key={t} onClick={() => setTab(t)} className={`border-b-2 py-3 ${tab === t ? 'border-blue-700 text-blue-700' : 'border-transparent text-slate-500'}`}>
              {t === 'feedback' ? 'Comentarios' : t === 'usuarios' ? 'Usuarios' : 'Equipos'}
            </button>
          ))}
        </nav>
      </div>
      <main className="mx-auto w-full max-w-6xl flex-1 overflow-auto p-8">
        {tab === 'feedback' && <FeedbackAdmin />}
        {tab === 'usuarios' && <UsersAdmin />}
        {tab === 'equipos' && <TeamsAdmin />}
      </main>
    </div>
  );
}

function FeedbackAdmin() {
  const [items, setItems] = useState<FeedbackItem[] | null>(null);
  const [status, setStatus] = useState<'' | FeedbackItem['status']>('');
  const [kind, setKind] = useState<'' | FeedbackItem['kind']>('');
  const toast = useStore.getState().showToast;
  const load = () => api<FeedbackItem[]>('GET', '/api/feedback').then(setItems).catch((e) => toast(e.message));
  useEffect(() => { load(); }, []);
  const shown = useMemo(() => (items ?? []).filter((f) => (!status || f.status === status) && (!kind || f.kind === kind)), [items, status, kind]);
  const patch = async (id: string, body: Partial<Pick<FeedbackItem, 'status' | 'adminNote'>>) => {
    try {
      await api('PATCH', `/api/feedback/${id}`, body);
      setItems((xs) => xs?.map((f) => (f.id === id ? { ...f, ...body } : f)) ?? null);
    } catch (e) { toast((e as Error).message); }
  };
  const exportCsv = () => {
    const q = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [['Fecha', 'Usuario', 'Email', 'Tipo', 'Estado', 'Comentario', 'Proyecto', 'Cámara', 'Versión', 'Respuesta']]
      .concat(shown.map((f) => [fmtDate(f.createdAt), f.userName, f.userEmail, KIND_LABEL[f.kind], STATUS_LABEL[f.status], f.text, f.context.projectName ?? '', f.context.camera ? `${f.context.camera.label} ${f.context.camera.ref}` : '', f.context.version ?? '', f.adminNote]));
    downloadBlob(new Blob(['﻿' + rows.map((r) => r.map(q).join(';')).join('\n')], { type: 'text/csv;charset=utf-8' }), 'viprojectcam_comentarios.csv');
  };
  const counts = (items ?? []).reduce<Record<string, number>>((a, f) => ({ ...a, [f.status]: (a[f.status] ?? 0) + 1 }), {});
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <select className="input w-44" value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
          <option value="">Todos los estados</option>
          {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v} ({counts[k] ?? 0})</option>)}
        </select>
        <select className="input w-40" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
          <option value="">Todos los tipos</option>
          {Object.entries(KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <button className="btn-ghost" onClick={load}>Actualizar</button>
        <button className="btn-ghost ml-auto" onClick={exportCsv} disabled={!shown.length}>Exportar a Excel (CSV)</button>
      </div>
      {!items ? <p className="text-slate-500">Cargando…</p> : shown.length === 0 ? <p className="text-slate-500">No hay comentarios con estos filtros.</p> : (
        <ul className="space-y-3">
          {shown.map((f) => (
            <li key={f.id} className="rounded-xl border bg-white p-4">
              <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
                <span className={`rounded px-2 py-0.5 font-semibold ${KIND_STYLE[f.kind]}`}>{KIND_LABEL[f.kind]}</span>
                <b className="text-sm">{f.userName}</b>
                <span className="text-slate-500">{f.userEmail} · {fmtDate(f.createdAt)}</span>
                <select className={`ml-auto rounded px-2 py-1 font-semibold ${STATUS_STYLE[f.status]}`} value={f.status} onChange={(e) => patch(f.id, { status: e.target.value as FeedbackItem['status'] })}>
                  {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
              <p className="whitespace-pre-wrap text-sm">{f.text}</p>
              <div className="mt-2 text-xs text-slate-500">
                {[f.context.projectName && `Proyecto: ${f.context.projectName}`, f.context.camera && `Cámara: ${f.context.camera.label} ${f.context.camera.ref}`, f.context.view && `Pantalla: ${f.context.view}`, f.context.version && `Versión ${f.context.version}`, f.context.screen].filter(Boolean).join(' · ')}
                {f.hasScreenshot && <> · <a className="font-semibold text-blue-700" href={`/api/feedback/${f.id}/screenshot`} target="_blank" rel="noreferrer">Ver captura</a></>}
              </div>
              <input
                className="input mt-2"
                placeholder="Respuesta o nota (la ve el usuario en «Mis comentarios»)"
                defaultValue={f.adminNote}
                onBlur={(e) => e.target.value !== f.adminNote && patch(f.id, { adminNote: e.target.value })}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function TempPassword({ who, pw, onClose }: { who: string; pw: string; onClose: () => void }) {
  return (
    <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
      Contraseña temporal de <b>{who}</b>: <code className="rounded bg-white px-2 py-0.5 text-base font-bold">{pw}</code>
      <div className="mt-1 text-xs">Pásasela por un canal seguro. Al entrar se le pedirá cambiarla. No se volverá a mostrar.</div>
      <button className="mt-2 text-xs font-semibold text-amber-900 underline" onClick={onClose}>Entendido</button>
    </div>
  );
}

function UsersAdmin() {
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [teams, setTeams] = useState<Team[]>([]);
  const [temp, setTemp] = useState<{ who: string; pw: string } | null>(null);
  const [nu, setNu] = useState({ name: '', email: '', role: 'invitado', teamId: '' });
  const me = useStore((s) => s.serverUser);
  const toast = useStore.getState().showToast;
  const load = async () => {
    try {
      setUsers(await api<AdminUser[]>('GET', '/api/admin/users'));
      setTeams((await api<{ teams: Team[] }>('GET', '/api/directory')).teams);
    } catch (e) { toast((e as Error).message); }
  };
  useEffect(() => { load(); }, []);
  const patch = async (id: string, body: Record<string, unknown>) => {
    try { await api('PATCH', `/api/admin/users/${id}`, body); await load(); await loadDirectory(); } catch (e) { toast((e as Error).message); }
  };
  const create = async () => {
    try {
      const r = await api<{ tempPassword: string }>('POST', '/api/admin/users', nu);
      setTemp({ who: nu.email, pw: r.tempPassword });
      setNu({ name: '', email: '', role: 'invitado', teamId: '' });
      await load(); await loadDirectory();
    } catch (e) { toast((e as Error).message); }
  };
  const reset = async (u: AdminUser) => {
    if (!confirm(`¿Restablecer la contraseña de ${u.name}?`)) return;
    try { setTemp({ who: u.email, pw: (await api<{ tempPassword: string }>('POST', `/api/admin/users/${u.id}/reset`)).tempPassword }); } catch (e) { toast((e as Error).message); }
  };
  return (
    <div>
      {temp && <TempPassword who={temp.who} pw={temp.pw} onClose={() => setTemp(null)} />}
      <div className="mb-6 rounded-xl border bg-white p-4">
        <b className="text-sm">Añadir usuario</b>
        <p className="mb-2 text-xs text-slate-500">Para instaladores externos o cuentas sin email de Visiotech. Los empleados pueden registrarse solos con su email corporativo.</p>
        <div className="flex flex-wrap gap-2">
          <input className="input w-48" placeholder="Nombre" value={nu.name} onChange={(e) => setNu({ ...nu, name: e.target.value })} />
          <input className="input w-60" placeholder="Email" type="email" value={nu.email} onChange={(e) => setNu({ ...nu, email: e.target.value })} />
          <select className="input w-36" value={nu.role} onChange={(e) => setNu({ ...nu, role: e.target.value })}>
            {Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <select className="input w-48" value={nu.teamId} onChange={(e) => setNu({ ...nu, teamId: e.target.value })}>
            <option value="">Sin equipo</option>
            {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          <button className="btn-primary" disabled={!nu.email} onClick={create}>Crear</button>
        </div>
      </div>
      {!users ? <p className="text-slate-500">Cargando…</p> : (
        <div className="overflow-x-auto rounded-xl border bg-white">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr><th className="px-3 py-2">Usuario</th><th>Rol</th><th>Equipo</th><th>Activo</th><th>Último acceso</th><th></th></tr>
            </thead>
            <tbody className="divide-y">
              {users.map((u) => (
                <tr key={u.id} className={u.active ? '' : 'opacity-50'}>
                  <td className="px-3 py-2"><b>{u.name}</b><div className="text-xs text-slate-500">{u.email}</div></td>
                  <td>
                    <select className="rounded border px-1.5 py-1" value={u.role} disabled={u.id === me?.id} onChange={(e) => patch(u.id, { role: e.target.value })}>
                      {Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                  </td>
                  <td>
                    <select className="rounded border px-1.5 py-1" value={u.teamId ?? ''} onChange={(e) => patch(u.id, { teamId: e.target.value || null })}>
                      <option value="">—</option>
                      {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                    </select>
                  </td>
                  <td><input type="checkbox" checked={u.active} disabled={u.id === me?.id} onChange={(e) => patch(u.id, { active: e.target.checked })} /></td>
                  <td className="text-xs text-slate-500">{fmtDate(u.lastLoginAt)}</td>
                  <td className="pr-3 text-right"><button className="text-xs font-semibold text-blue-700" onClick={() => reset(u)}>Restablecer contraseña</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function TeamsAdmin() {
  const [teams, setTeams] = useState<Team[]>([]);
  const [name, setName] = useState('');
  const toast = useStore.getState().showToast;
  const load = async () => setTeams((await api<{ teams: Team[] }>('GET', '/api/directory')).teams);
  useEffect(() => { load().catch((e) => toast(e.message)); }, []);
  const add = async () => {
    try { await api('POST', '/api/admin/teams', { name }); setName(''); await load(); await loadDirectory(); } catch (e) { toast((e as Error).message); }
  };
  const del = async (t: Team) => {
    if (!confirm(`¿Eliminar el equipo «${t.name}»? Sus miembros se quedan sin equipo.`)) return;
    try { await api('DELETE', `/api/admin/teams/${t.id}`); await load(); await loadDirectory(); } catch (e) { toast((e as Error).message); }
  };
  return (
    <div className="max-w-xl">
      <p className="mb-3 text-sm text-slate-500">Los equipos sirven para compartir un proyecto con varias personas a la vez.</p>
      <div className="mb-4 flex gap-2">
        <input className="input" placeholder="Nombre del equipo" value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn-primary" disabled={!name.trim()} onClick={add}>Añadir</button>
      </div>
      <ul className="divide-y rounded-xl border bg-white">
        {teams.length === 0 && <li className="p-3 text-sm text-slate-500">Sin equipos todavía.</li>}
        {teams.map((t) => (
          <li key={t.id} className="flex items-center p-3 text-sm">
            <span className="flex-1">{t.name}</span>
            <button className="text-xs text-red-600" onClick={() => del(t)}>Eliminar</button>
          </li>
        ))}
      </ul>
    </div>
  );
}
