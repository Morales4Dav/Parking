import { LANGS, getLang, setLang, type Lang } from './i18n';
import type { CameraProduct, Project, Team, User } from './types';
import { api, ApiError } from './api';
import { useStore } from './store/store';
import { setCatalog } from './data/catalog';
import { setNvrs, type Nvr } from './data/nvr';
import { setCustomNetProducts, type NetProduct } from './data/network';
import { setDirectory } from './data/users';

/**
 * Sincronización con el servidor: el store sigue siendo el que usa la interfaz y aquí se suben sus
 * cambios (guardado diferido) y se descargan proyectos, catálogo y directorio de usuarios.
 */

export interface ServerUser extends User { mustChangePassword?: boolean; lang?: string }
type Summary = Omit<Project, 'floors'> & { cameraCount: number; version: number; permission: string };

const versions = new Map<string, number>(); // versión del servidor de cada proyecto
const full = new Set<string>(); // proyectos descargados completos (los únicos que se suben)
let last = new Map<string, Project>();
let timers = new Map<string, ReturnType<typeof setTimeout>>();
let started = false;
let lastList: Project[] | null = null;

export async function loadDirectory() {
  const d = await api<{ users: User[]; teams: Team[] }>('GET', '/api/directory');
  setDirectory(d.users, d.teams);
}

export async function loadProjects() {
  const list = await api<Summary[]>('GET', '/api/projects');
  const keep = useStore.getState().projects.filter((p) => full.has(p.id));
  const projects: Project[] = list.map((s) => {
    versions.set(s.id, s.version);
    const have = keep.find((p) => p.id === s.id);
    if (have && full.has(s.id)) return have;
    // resumen: sin plantas; se descargan al abrir
    return { ...s, floors: [], cameraCount: s.cameraCount } as unknown as Project;
  });
  last = new Map(projects.map((p) => [p.id, p]));
  lastList = projects;
  useStore.setState({ projects });
}

export async function boot(user: ServerUser) {
  // El idioma elegido por el usuario manda sobre el del navegador; si aún no tiene, se le guarda el actual
  if (user.lang && LANGS.some((l) => l.id === user.lang)) { if (user.lang !== getLang()) setLang(user.lang as Lang); }
  else void api('PUT', '/api/me/lang', { lang: getLang() }).catch(() => undefined);
  const catalog = await api<CameraProduct[]>('GET', '/api/catalog');
  setCatalog(catalog);
  setNvrs(await api<Nvr[]>('GET', '/api/nvr').catch(() => []));
  setCustomNetProducts(await api<NetProduct[]>('GET', '/api/netproducts').catch(() => []));
  await loadDirectory();
  useStore.setState({ currentUserId: user.id, serverUser: user });
  await loadProjects();
  start();
}

/** Descarga el proyecto completo (si solo tenemos el resumen). */
export async function ensureFull(id: string, force = false): Promise<Project | null> {
  if (full.has(id) && !force) return useStore.getState().projects.find((p) => p.id === id) ?? null;
  try {
    const r = await api<{ project: Project; version: number }>('GET', `/api/projects/${id}`);
    versions.set(id, r.version);
    full.add(id);
    last.set(id, r.project); // no es un cambio local: que no se vuelva a subir
    const projects = useStore.getState().projects.map((p) => (p.id === id ? r.project : p));
    lastList = projects;
    useStore.setState({ projects });
    return r.project;
  } catch (e) {
    useStore.getState().showToast((e as Error).message);
    return null;
  }
}

/** Abre un proyecto descargándolo de nuevo (así se ven los últimos cambios de otros usuarios). */
export async function openProjectFromServer(id: string) {
  if (await ensureFull(id, true)) useStore.getState().openProject(id);
}

async function push(id: string) {
  const p = useStore.getState().projects.find((x) => x.id === id);
  if (!p || !full.has(id)) return;
  try {
    const r = await api<{ version: number }>('PUT', `/api/projects/${id}`, { project: p, baseVersion: versions.get(id) });
    versions.set(id, r.version);
    useStore.setState({ saveState: 'guardado' });
  } catch (e) {
    const err = e as ApiError;
    useStore.setState({ saveState: 'error' });
    if (err.status === 409) useStore.getState().showToast(`${err.message}. Vuelve a abrir el proyecto para ver sus cambios (los tuyos no se han guardado).`);
    else if (err.status === 403) useStore.getState().showToast('Solo lectura: no tienes permiso para guardar cambios en este proyecto.');
    else useStore.getState().showToast(`No se ha podido guardar: ${err.message}`);
  }
}

function start() {
  if (started) return;
  started = true;
  useStore.subscribe((state) => {
    if (state.projects === lastList) return; // solo interesan cambios en proyectos
    lastList = state.projects;
    const now = new Map(state.projects.map((p) => [p.id, p]));
    const changed: string[] = [];
    const removed: string[] = [];
    for (const [id, p] of now) {
      const prev = last.get(id);
      if (prev === p) continue;
      if (!prev) full.add(id); // creado, importado o duplicado aquí: es completo
      if (full.has(id)) changed.push(id);
    }
    for (const id of last.keys()) if (!now.has(id)) removed.push(id);
    last = now; // antes de cualquier setState: el subscribe es reentrante
    for (const id of changed) {
      clearTimeout(timers.get(id));
      timers.set(id, setTimeout(() => push(id), 800));
    }
    for (const id of removed) {
      clearTimeout(timers.get(id));
      full.delete(id);
      versions.delete(id);
      api('DELETE', `/api/projects/${id}`).catch((e) => useStore.getState().showToast((e as Error).message));
    }
    if (changed.length && useStore.getState().saveState !== 'guardando') useStore.setState({ saveState: 'guardando' });
  });
}

/** Al salir: se olvida todo lo descargado. */
export function resetSync() {
  versions.clear();
  full.clear();
  last = new Map();
  for (const t of timers.values()) clearTimeout(t);
  timers = new Map();
  lastList = null;
}
