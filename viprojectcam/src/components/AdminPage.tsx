import { useEffect, useMemo, useState } from 'react';
import NetProductsManager from './NetProductsManager';
import { api } from '../api';
import { useStore } from '../store/store';
import { ROLE_LABEL } from '../data/users';
import { loadDirectory } from '../sync';
import type { Team, User } from '../types';
import AppHeader from './AppHeader';
import { KIND_LABEL, KIND_STYLE, STATUS_LABEL, STATUS_STYLE, type FeedbackItem } from './Feedback';
import { downloadBlob } from '../lib/projectFile';
import * as XLSX from 'xlsx';
import { CATALOG, refOf } from '../data/catalog';

const fmtDate = (s?: string) => (s ? new Date(s).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' }) : '—');

function Header({ title, subtitle }: { title: string; subtitle: string }) {
  const setView = useStore((s) => s.setView);
  return (
    <AppHeader right={<button className="btn-ghost" onClick={() => setView('proyectos')}>Volver a proyectos</button>}>
      <div className="border-l border-vt-line pl-5">
        <div className="text-xs text-[#9a9a9a]">Proyectos / {title}</div>
        <div className="font-title text-[18px] font-semibold text-vt-ink">{subtitle}</div>
      </div>
    </AppHeader>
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
  const [tab, setTab] = useState<'uso' | 'feedback' | 'usuarios' | 'equipos' | 'productos'>('uso');
  return (
    <div className="flex h-full flex-col">
      <Header title="Administración" subtitle="Uso, comentarios, usuarios, equipos y productos" />
      <div className="border-b bg-white px-8">
        <nav className="mx-auto flex max-w-6xl gap-6 text-sm font-semibold">
          {(['uso', 'feedback', 'usuarios', 'equipos', 'productos'] as const).map((t) => (
            <button key={t} onClick={() => setTab(t)} className={`border-b-2 py-3 font-title text-[15px] ${tab === t ? 'border-vt-red text-vt-red' : 'border-transparent text-slate-500'}`}>
              {t === 'uso' ? 'Uso y gráficas' : t === 'feedback' ? 'Comentarios' : t === 'usuarios' ? 'Usuarios' : t === 'equipos' ? 'Equipos' : 'Productos de red'}
            </button>
          ))}
        </nav>
      </div>
      <main className="mx-auto w-full max-w-6xl flex-1 overflow-auto p-8">
        {tab === 'uso' && <UsageAdmin />}
        {tab === 'feedback' && <FeedbackAdmin />}
        {tab === 'usuarios' && <UsersAdmin />}
        {tab === 'equipos' && <TeamsAdmin />}
        {tab === 'productos' && <div className="card max-w-3xl p-6"><h2 className="mb-3 font-title text-[22px] text-vt-ink">Productos de comunicaciones</h2><NetProductsManager /></div>}
      </main>
    </div>
  );
}

/* ------------------------------ Uso y gráficas ------------------------------ */

interface Stats {
  totals: { users: number; activeUsers30: number; projects: number; projects30: number; cameras: number; informes30: number; excel30: number };
  weekly: { week: string; proyectos: number; accesos: number; informes: number; usuarios: number }[];
  users: { id: string; name: string; email: string; role: User['role']; active: boolean; createdAt: string; lastLoginAt?: string; projects: number; cameras: number; lastProject?: string; accesos30: number; abiertos30: number; creados30: number; informes30: number; excel30: number }[];
  topProducts: { productId: string; count: number }[];
  byType: Record<string, number>;
}

const RED = '#ca181a';
const GRAY = '#6f6f6f';
const shortDate = (iso: string) => new Date(iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });

function StatTile({ label, value, hint }: { label: string; value: number | string; hint?: string }) {
  return (
    <div className="card px-5 py-4">
      <div className="text-[12px] text-[#8a8a8a]">{label}</div>
      <div className="font-title text-[30px] font-semibold leading-tight text-vt-ink">{typeof value === 'number' ? value.toLocaleString('es-ES') : value}</div>
      {hint && <div className="text-[11.5px] text-[#9a9a9a]">{hint}</div>}
    </div>
  );
}

/** Barras verticales de una serie por semana (con el valor al pasar el ratón). */
function WeekBars({ data, color, unit }: { data: { label: string; value: number; title: string }[]; color: string; unit: string }) {
  const W = 520, H = 170, padL = 28, padB = 22, padT = 10;
  const max = Math.max(1, ...data.map((d) => d.value));
  const nice = max <= 5 ? 5 : Math.ceil(max / 5) * 5;
  const bw = (W - padL - 8) / data.length;
  const y = (v: number) => H - padB - ((H - padB - padT) * v) / nice;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`${unit} por semana`}>
      {[0, Math.round(nice / 2), nice].map((v) => (
        <g key={v}>
          <line x1={padL} x2={W - 4} y1={y(v)} y2={y(v)} stroke="#ececec" />
          <text x={padL - 6} y={y(v) + 3} textAnchor="end" fontSize="10" fill="#8a8a8a">{v}</text>
        </g>
      ))}
      {data.map((d, i) => {
        const x = padL + i * bw + 3;
        const h = H - padB - y(d.value);
        return (
          <g key={d.label}>
            <rect x={x - 2} y={padT} width={bw - 2} height={H - padB - padT} fill="transparent"><title>{d.title}</title></rect>
            {d.value > 0 && <path d={`M${x},${H - padB} v${-Math.max(h - 4, 0)} q0,-4 4,-4 h${bw - 14} q4,0 4,4 v${Math.max(h - 4, 0)} z`} fill={color} pointerEvents="none" />}
            {i % 2 === 1 && <text x={x + (bw - 6) / 2} y={H - 6} textAnchor="middle" fontSize="10" fill="#8a8a8a">{d.label}</text>}
          </g>
        );
      })}
      <line x1={padL} x2={W - 4} y1={H - padB} y2={H - padB} stroke="#cfcfcf" />
    </svg>
  );
}

/** Barras horizontales con etiqueta y valor (ranking). */
function RankBars({ rows, color }: { rows: { label: string; value: number; sub?: string }[]; color: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length) return <p className="text-sm text-vt-mute">Sin datos todavía.</p>;
  return (
    <ul className="space-y-2">
      {rows.map((r) => (
        <li key={r.label} className="grid grid-cols-[minmax(0,180px)_1fr_40px] items-center gap-3 text-[13px]" title={`${r.label}: ${r.value}`}>
          <span className="truncate text-vt-ink">{r.label}{r.sub && <span className="ml-1 text-[11px] text-[#9a9a9a]">{r.sub}</span>}</span>
          <span className="h-3 rounded-r bg-[#f1f1f1]"><span className="block h-3 rounded-r" style={{ width: `${(r.value / max) * 100}%`, background: color }} /></span>
          <b className="text-right text-vt-ink">{r.value}</b>
        </li>
      ))}
    </ul>
  );
}

function UsageAdmin() {
  const [st, setSt] = useState<Stats | null>(null);
  const [sort, setSort] = useState<'projects' | 'accesos30' | 'lastLoginAt'>('projects');
  useEffect(() => { api<Stats>('GET', '/api/admin/stats').then(setSt).catch((e) => useStore.getState().showToast(e.message)); }, []);
  if (!st) return <p className="text-vt-mute">Cargando estadísticas…</p>;
  const t = st.totals;
  const weeks = st.weekly.map((w) => ({ ...w, label: shortDate(w.week) }));
  const users = [...st.users].sort((a, b) => sort === 'lastLoginAt' ? (b.lastLoginAt ?? '').localeCompare(a.lastLoginAt ?? '') : (b[sort] as number) - (a[sort] as number));
  const productLabel = (id: string) => { const p = CATALOG.find((x) => x.id === id); return p ? refOf(p) : id === 'GENERICA' ? 'Cámara genérica' : id; };
  const download = () => {
    const rows = [['Usuario', 'Email', 'Rol', 'Proyectos', 'Cámaras', 'Accesos (30 d)', 'Proyectos abiertos (30 d)', 'Proyectos creados (30 d)', 'Informes PDF (30 d)', 'Excel (30 d)', 'Último acceso', 'Último proyecto', 'Alta']]
      .concat(users.map((u) => [u.name, u.email, ROLE_LABEL[u.role], String(u.projects), String(u.cameras), String(u.accesos30), String(u.abiertos30), String(u.creados30), String(u.informes30), String(u.excel30), fmtDate(u.lastLoginAt), fmtDate(u.lastProject), fmtDate(u.createdAt)]));
    const ws = XLSX.utils.aoa_to_sheet(rows);
    const ws2 = XLSX.utils.aoa_to_sheet([['Semana (lunes)', 'Proyectos creados', 'Accesos', 'Informes PDF', 'Usuarios activos'], ...st.weekly.map((w) => [w.week, w.proyectos, w.accesos, w.informes, w.usuarios])]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Usuarios');
    XLSX.utils.book_append_sheet(wb, ws2, 'Semanas');
    XLSX.writeFile(wb, `viprojectcam-uso-${new Date().toISOString().slice(0, 10)}.xlsx`);
  };
  const thSort = (k: typeof sort, label: string) => (
    <th className="cursor-pointer px-3 py-2 text-right" onClick={() => setSort(k)}>{label}{sort === k ? ' ▾' : ''}</th>
  );
  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between">
        <div>
          <h2 className="font-title text-[26px] font-normal text-vt-ink">Uso de Viprojectcam</h2>
          <p className="text-sm text-vt-mute">Quién lo usa y cuánto. La actividad (accesos, informes, Excel) se registra desde esta versión.</p>
        </div>
        <button className="btn-ghost" onClick={download}>⬇ Descargar Excel</button>
      </div>

      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        <StatTile label="Usuarios" value={t.users} />
        <StatTile label="Activos (30 días)" value={t.activeUsers30} hint={t.users ? `${Math.round((t.activeUsers30 / t.users) * 100)} % de los usuarios` : undefined} />
        <StatTile label="Proyectos" value={t.projects} />
        <StatTile label="Proyectos nuevos (30 días)" value={t.projects30} />
        <StatTile label="Cámaras en proyectos" value={t.cameras} />
        <StatTile label="Informes PDF (30 días)" value={t.informes30} hint={`${t.excel30} Excel de material`} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card px-5 py-4">
          <h3 className="font-title text-[16px] font-semibold text-vt-ink">Proyectos creados por semana</h3>
          <p className="mb-2 text-[12px] text-[#8a8a8a]">Últimas 12 semanas</p>
          <WeekBars data={weeks.map((w) => ({ label: w.label, value: w.proyectos, title: `Semana del ${w.label}: ${w.proyectos} proyectos` }))} color={RED} unit="Proyectos" />
        </div>
        <div className="card px-5 py-4">
          <h3 className="font-title text-[16px] font-semibold text-vt-ink">Accesos por semana</h3>
          <p className="mb-2 text-[12px] text-[#8a8a8a]">Inicios de sesión · últimas 12 semanas</p>
          <WeekBars data={weeks.map((w) => ({ label: w.label, value: w.accesos, title: `Semana del ${w.label}: ${w.accesos} accesos de ${w.usuarios} usuarios` }))} color={GRAY} unit="Accesos" />
        </div>
        <div className="card px-5 py-4">
          <h3 className="mb-3 font-title text-[16px] font-semibold text-vt-ink">Proyectos por usuario</h3>
          <RankBars rows={[...st.users].filter((u) => u.projects > 0).sort((a, b) => b.projects - a.projects).slice(0, 12).map((u) => ({ label: u.name, value: u.projects, sub: `${u.cameras} cám.` }))} color={RED} />
        </div>
        <div className="card px-5 py-4">
          <h3 className="mb-3 font-title text-[16px] font-semibold text-vt-ink">Cámaras más usadas</h3>
          <RankBars rows={st.topProducts.slice(0, 12).map((p) => ({ label: productLabel(p.productId), value: p.count }))} color={GRAY} />
        </div>
      </div>

      <div className="card px-5 py-4">
        <h3 className="mb-3 font-title text-[16px] font-semibold text-vt-ink">Proyectos por tipo</h3>
        <RankBars rows={Object.entries(st.byType).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ label: k === 'perimetral' ? 'Perimetral' : k === 'lpr' ? 'LPR' : 'Genérico', value: v }))} color={RED} />
      </div>

      <div className="card overflow-hidden">
        <div className="flex items-center justify-between px-5 pt-4">
          <h3 className="font-title text-[16px] font-semibold text-vt-ink">Actividad por usuario</h3>
          <span className="text-[12px] text-[#8a8a8a]">Pulsa una columna para ordenar</span>
        </div>
        <table className="mt-2 w-full text-sm">
          <thead className="border-b border-vt-line text-[12px] uppercase tracking-wide text-[#8a8a8a]">
            <tr>
              <th className="px-5 py-2 text-left">Usuario</th>
              {thSort('projects', 'Proyectos')}
              <th className="px-3 py-2 text-right">Cámaras</th>
              {thSort('accesos30', 'Accesos 30 d')}
              <th className="px-3 py-2 text-right">Abiertos 30 d</th>
              <th className="px-3 py-2 text-right">PDF 30 d</th>
              <th className="px-3 py-2 text-right">Excel 30 d</th>
              {thSort('lastLoginAt', 'Último acceso')}
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className={`border-b border-[#f0f0f0] ${u.active ? '' : 'text-slate-400'}`}>
                <td className="px-5 py-2"><b className="font-title text-[15px] text-vt-ink">{u.name}</b><div className="text-[11.5px] text-[#9a9a9a]">{u.email} · {ROLE_LABEL[u.role]}{u.active ? '' : ' · desactivado'}</div></td>
                <td className="px-3 text-right font-semibold">{u.projects}</td>
                <td className="px-3 text-right">{u.cameras}</td>
                <td className="px-3 text-right">{u.accesos30}</td>
                <td className="px-3 text-right">{u.abiertos30}</td>
                <td className="px-3 text-right">{u.informes30}</td>
                <td className="px-3 text-right">{u.excel30}</td>
                <td className="px-3 text-right text-[12.5px]">{fmtDate(u.lastLoginAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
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
                {f.hasScreenshot && <> · <a className="font-semibold text-vt-red" href={`/api/feedback/${f.id}/screenshot`} target="_blank" rel="noreferrer">Ver captura</a></>}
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
                  <td className="pr-3 text-right"><button className="text-xs font-semibold text-vt-red" onClick={() => reset(u)}>Restablecer contraseña</button></td>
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
