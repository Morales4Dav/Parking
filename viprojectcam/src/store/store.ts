import { create } from 'zustand';
import { persist, type PersistStorage, type StorageValue } from 'zustand/middleware';
import { del, get, set } from 'idb-keyval';
import { syncBlindCovers } from '../lib/blindCover';
import { productFor } from '../data/catalog';
import type { BaseKind, Floor, LinkMedium, Markup, NetKind, NetLink, NetNode, PlacedCamera, PlanOverlay, Project, ProjectType, User, Wall } from '../types';
import { NET_KIND_PREFIX, genericOf } from '../data/network';
import { USERS } from '../data/users';
import { SERVER_MODE } from '../api';
import type { ServerUser } from '../sync';
import { dest } from '../lib/geo';

/**
 * Persistencia en IndexedDB con escritura diferida: arrastrar una cámara genera muchos
 * cambios por segundo y los planos pueden pesar varios MB.
 */
let pending: { name: string; value: StorageValue<unknown> } | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
const flush = () => {
  if (!pending) return;
  const { name, value } = pending;
  pending = null;
  void set(name, JSON.stringify(value));
};
if (typeof window !== 'undefined') window.addEventListener('beforeunload', flush);
const idbStorage: PersistStorage<unknown> = {
  getItem: async (k) => {
    const raw = await get<string>(k);
    return raw ? (JSON.parse(raw) as StorageValue<unknown>) : null;
  },
  setItem: (name, value) => {
    pending = { name, value };
    if (timer) clearTimeout(timer);
    timer = setTimeout(flush, 400);
  },
  removeItem: (k) => del(k),
};

export const uid = (p = 'id') => `${p}-${Math.random().toString(36).slice(2, 9)}${Date.now().toString(36).slice(-3)}`;

export type Tool = 'select' | 'muro' | 'columna' | 'regla' | 'muneco' | 'texto' | 'calibrar' | 'linea' | 'poligono' | 'rectangulo' | 'circulo' | 'nodo' | 'enlace';
/** `ch`: lente seleccionada de una cámara de varios canales (0 = canal 2). */
export type Selection = { kind: 'camera' | 'wall' | 'overlay' | 'markup' | 'node' | 'link'; id: string; ch?: number } | null;
export type View = 'proyectos' | 'editor' | 'presupuesto' | 'admin' | 'feedback';

export interface Layers {
  dori: boolean;
  ir: boolean;
  ciega: boolean;
  sombras: boolean;
  analitica: boolean;
  cableado: boolean;
  etiquetas: boolean;
  /** Red de comunicaciones (tramos, nodos y haces de radio). Ausente = visible. */
  red?: boolean;
}

interface State {
  currentUserId: string | null;
  projects: Project[];
  openProjectId: string | null;
  view: View;
  /** Modo servidor: usuario con sesión iniciada y estado del guardado. */
  serverUser?: ServerUser;
  saveState: 'guardado' | 'guardando' | 'error' | null;
  selection: Selection;
  tool: Tool;
  /** Qué coloca la herramienta Red y con qué medio une la herramienta Enlace. */
  netKind: NetKind;
  linkMedium: LinkMedium;
  drawColor: string;
  layers: Layers;
  toast: string | null;

  login(userId: string | null): void;
  setView(v: View): void;
  openProject(id: string | null): void;
  createProject(input: { name: string; client?: string; type: ProjectType; base: BaseKind }): string;
  updateProject(id: string, patch: Partial<Project> | ((p: Project) => Partial<Project>)): void;
  deleteProject(id: string): void;
  importProject(p: Project): void;
  duplicateProject(id: string): void;

  updateFloor(fn: (f: Floor) => Partial<Floor>): void;
  addCamera(c: Omit<PlacedCamera, 'id' | 'label'>): string;
  updateCamera(id: string, patch: Partial<PlacedCamera>): void;
  removeCamera(id: string): void;
  /** Copia una cámara con todos sus ajustes, a 5 m de la original; devuelve el id de la copia. */
  duplicateCamera(id: string): string | null;
  addWall(w: Omit<Wall, 'id'>): string;
  updateWall(id: string, patch: Partial<Wall>): void;
  removeWall(id: string): void;
  addMarkup(m: Omit<Markup, 'id'>): string;
  updateMarkup(id: string, patch: Partial<Markup>): void;
  removeMarkup(id: string): void;
  addNode(n: Omit<NetNode, 'id' | 'label' | 'productId' | 'heightM'> & Partial<NetNode>): string;
  updateNode(id: string, patch: Partial<NetNode>): void;
  removeNode(id: string): void;
  addLink(l: Omit<NetLink, 'id'>): string;
  updateLink(id: string, patch: Partial<NetLink>): void;
  removeLink(id: string): void;
  setNetTool(t: { netKind?: NetKind; linkMedium?: LinkMedium; drawColor?: string }): void;
  addOverlay(o: Omit<PlanOverlay, 'id'>): string;
  updateOverlay(id: string, patch: Partial<PlanOverlay>): void;
  removeOverlay(id: string): void;

  select(s: Selection): void;
  setTool(t: Tool): void;
  toggleLayer(k: keyof Layers): void;
  showToast(msg: string | null): void;
}

const now = () => new Date().toISOString();

const newFloor = (name: string): Floor => ({ id: uid('fl'), name, overlays: [], walls: [], devices: [], markups: [] });

export const useStore = create<State>()(
  persist(
    (setS, getS) => {
      const patchOpen = (fn: (p: Project) => Partial<Project>) => {
        const id = getS().openProjectId;
        if (!id) return;
        setS((s) => ({
          projects: s.projects.map((p) => (p.id === id ? { ...p, ...fn(p), updatedAt: now() } : p)),
        }));
      };
      // Tras cada cambio, las cámaras de ángulo ciego siguen a su térmica principal.
      const normalize = (f: Floor): Floor => {
        const devices = syncBlindCovers(f.devices, () => uid('cam'));
        return devices === f.devices ? f : { ...f, devices };
      };
      const floorPatch = (fn: (f: Floor) => Partial<Floor>) =>
        patchOpen((p) => ({ floors: p.floors.map((f, i) => (i === 0 ? normalize({ ...f, ...fn(f) }) : f)) }));

      return {
        currentUserId: null,
        projects: [],
        openProjectId: null,
        view: 'proyectos',
        selection: null,
        tool: 'select',
        netKind: 'rack',
        linkMedium: 'utp',
        drawColor: '#1d4ed8',
        layers: { dori: true, ir: true, ciega: true, sombras: true, analitica: true, cableado: false, etiquetas: true },
        toast: null,
        saveState: null,

        login: (userId) => setS({ currentUserId: userId, view: 'proyectos', openProjectId: null }),
        setView: (view) => setS({ view }),
        openProject: (id) => setS({ openProjectId: id, view: id ? 'editor' : 'proyectos', selection: null, tool: 'select' }),

        createProject: ({ name, client, type, base }) => {
          const id = uid('pr');
          const p: Project = {
            id,
            name: name.trim() || 'Proyecto sin nombre',
            client: client?.trim() || undefined,
            type,
            base,
            baseLayer: base === 'mapa' ? 'satelite' : 'blanco',
            ownerId: getS().currentUserId ?? 'u-admin',
            shares: [],
            center: { lat: 40.4168, lng: -3.7038, zoom: base === 'mapa' ? 17 : 18 },
            floors: [newFloor(base === 'mapa' ? 'Exterior' : 'Planta baja')],
            createdAt: now(),
            updatedAt: now(),
          };
          setS((s) => ({ projects: [p, ...s.projects] }));
          return id;
        },
        updateProject: (id, patch) =>
          setS((s) => ({
            projects: s.projects.map((p) =>
              p.id === id ? { ...p, ...(typeof patch === 'function' ? patch(p) : patch), updatedAt: now() } : p,
            ),
          })),
        deleteProject: (id) => setS((s) => ({ projects: s.projects.filter((p) => p.id !== id) })),
        importProject: (p) =>
          setS((s) => ({
            projects: [
              { ...p, id: uid('pr'), ownerId: s.currentUserId ?? p.ownerId, shares: [], updatedAt: now() },
              ...s.projects,
            ],
          })),
        duplicateProject: (id) => {
          const src = getS().projects.find((p) => p.id === id);
          if (!src) return;
          const copy: Project = JSON.parse(JSON.stringify(src));
          copy.id = uid('pr');
          copy.name = `${src.name} (copia)`;
          copy.ownerId = getS().currentUserId ?? src.ownerId;
          copy.shares = [];
          copy.createdAt = copy.updatedAt = now();
          setS((s) => ({ projects: [copy, ...s.projects] }));
        },

        updateFloor: floorPatch,
        addCamera: (c) => {
          const id = uid('cam');
          floorPatch((f) => {
            const nums = f.devices.map((d) => parseInt(d.label.replace(/\D/g, ''), 10) || 0);
            const label = `C${Math.max(0, ...nums) + 1}`;
            return { devices: [...f.devices, { ...c, id, label }] };
          });
          return id;
        },
        updateCamera: (id, patch) =>
          floorPatch((f) => ({ devices: f.devices.map((d) => (d.id === id ? { ...d, ...freezeChannels(d, patch) } : d)) })),
        duplicateCamera: (id) => {
          const p = getS().projects.find((x) => x.id === getS().openProjectId);
          const src = p?.floors[0].devices.find((d) => d.id === id);
          if (!src) return null;
          const { id: _old, label: _label, locked: _locked, ...rest } = src;
          const newId = getS().addCamera({ ...JSON.parse(JSON.stringify(rest)), position: dest(src.position, 5, src.bearingDeg + 90) });
          setS({ selection: { kind: 'camera', id: newId } });
          return newId;
        },
        removeCamera: (id) => {
          floorPatch((f) => ({ devices: f.devices.filter((d) => d.id !== id), links: f.links?.filter((l) => l.a !== id && l.b !== id) }));
          setS({ selection: null });
        },
        addWall: (w) => {
          const id = uid('w');
          floorPatch((f) => ({ walls: [...f.walls, { ...w, id }] }));
          return id;
        },
        updateWall: (id, patch) =>
          floorPatch((f) => ({ walls: f.walls.map((w) => (w.id === id ? { ...w, ...patch } : w)) })),
        removeWall: (id) => {
          floorPatch((f) => ({ walls: f.walls.filter((w) => w.id !== id) }));
          setS({ selection: null });
        },
        addMarkup: (m) => {
          const id = uid('mk');
          floorPatch((f) => ({ markups: [...f.markups, { ...m, id }] }));
          return id;
        },
        updateMarkup: (id, patch) =>
          floorPatch((f) => ({ markups: f.markups.map((m) => (m.id === id ? { ...m, ...patch } : m)) })),
        addNode: (n) => {
          const id = uid('nd');
          floorPatch((f) => {
            const pre = NET_KIND_PREFIX[n.kind];
            const nums = (f.nodes ?? []).filter((x) => x.kind === n.kind).map((x) => parseInt(x.label.replace(/\D/g, ''), 10) || 0);
            const last = [...(f.nodes ?? [])].reverse().find((x) => x.kind === n.kind);
            const node: NetNode = {
              label: `${pre}${Math.max(0, ...nums) + 1}`,
              productId: last?.productId ?? genericOf(n.kind),
              heightM: last?.heightM ?? (n.kind === 'radio' ? 6 : n.kind === 'caja' ? 4 : 1),
              ...n,
              id,
            };
            return { nodes: [...(f.nodes ?? []), node] };
          });
          return id;
        },
        updateNode: (id, patch) => floorPatch((f) => ({ nodes: (f.nodes ?? []).map((n) => (n.id === id ? { ...n, ...patch } : n)) })),
        removeNode: (id) => {
          floorPatch((f) => ({ nodes: (f.nodes ?? []).filter((n) => n.id !== id), links: (f.links ?? []).filter((l) => l.a !== id && l.b !== id) }));
          setS({ selection: null });
        },
        addLink: (l) => {
          const id = uid('ln');
          floorPatch((f) => ({ links: [...(f.links ?? []), { ...l, id }] }));
          return id;
        },
        updateLink: (id, patch) => floorPatch((f) => ({ links: (f.links ?? []).map((l) => (l.id === id ? { ...l, ...patch } : l)) })),
        removeLink: (id) => {
          floorPatch((f) => ({ links: (f.links ?? []).filter((l) => l.id !== id) }));
          setS({ selection: null });
        },
        setNetTool: (t) => setS(t),
        removeMarkup: (id) => {
          floorPatch((f) => ({ markups: f.markups.filter((m) => m.id !== id) }));
          setS({ selection: null });
        },
        addOverlay: (o) => {
          const id = uid('ov');
          floorPatch((f) => ({ overlays: [...f.overlays, { ...o, id }] }));
          return id;
        },
        updateOverlay: (id, patch) =>
          floorPatch((f) => ({ overlays: f.overlays.map((o) => (o.id === id ? { ...o, ...patch } : o)) })),
        removeOverlay: (id) => {
          floorPatch((f) => ({ overlays: f.overlays.filter((o) => o.id !== id) }));
          setS({ selection: null });
        },

        select: (selection) => setS({ selection }),
        setTool: (tool) => setS({ tool }),
        toggleLayer: (k) => setS((s) => ({ layers: { ...s.layers, [k]: k === 'red' ? s.layers.red === false : !s.layers[k] } })),
        showToast: (toast) => setS({ toast }),
      };
    },
    {
      storage: idbStorage as PersistStorage<Partial<State>>,
      // En modo servidor los proyectos y la sesión viven en el servidor: en el navegador solo las capas.
      name: SERVER_MODE ? 'viprojectcam-server' : 'viprojectcam',
      partialize: (s) => (SERVER_MODE ? { layers: s.layers } : { currentUserId: s.currentUserId, projects: s.projects, layers: s.layers }),
    },
  ),
);

/**
 * Lentes que se orientan por separado (la fija de un PTZ tándem, la PT de una cámara tándem): al girar el
 * canal 1 se quedan donde estaban; hasta entonces lo seguían.
 */
function freezeChannels(cam: PlacedCamera, patch: Partial<PlacedCamera>): Partial<PlacedCamera> {
  if (patch.bearingDeg == null || patch.bearingDeg === cam.bearingDeg || patch.channels) return patch;
  const specs = productFor(cam)?.channels;
  if (!specs?.some((c) => !c.linked)) return patch;
  const channels = specs.map((c, i) => {
    const cur = cam.channels?.[i] ?? {};
    return !c.linked && cur.bearingDeg == null ? { ...cur, bearingDeg: (cam.bearingDeg + (c.offsetDeg ?? 0)) % 360 } : cur;
  });
  return { ...patch, channels };
}

/* ---------- selectores y permisos ---------- */

export const useCurrentUser = (): User | undefined => {
  const id = useStore((s) => s.currentUserId);
  return USERS.find((u) => u.id === id);
};

export const useOpenProject = () => {
  const id = useStore((s) => s.openProjectId);
  return useStore((s) => s.projects.find((p) => p.id === id));
};

export function permissionFor(p: Project, u: User | undefined): 'propietario' | 'editar' | 'ver' | null {
  if (!u) return null;
  if (p.ownerId === u.id) return 'propietario';
  if (u.role === 'admin') return 'editar';
  const shares = p.shares.filter((s) => s.userId === u.id || (s.teamId && s.teamId === u.teamId));
  if (shares.some((s) => s.permission === 'editar')) return 'editar';
  if (shares.length) return 'ver';
  return null;
}

export const canEdit = (p: Project, u: User | undefined) => {
  const perm = permissionFor(p, u);
  return perm === 'propietario' || perm === 'editar';
};
