import { useState } from 'react';
import { api, SERVER_MODE } from '../api';
import { useStore } from '../store/store';
import { mapRef } from '../lib/mapRef';
import { productFor, refOf } from '../data/catalog';

const KINDS = [
  { id: 'error', label: 'Error', hint: 'Algo no funciona o un cálculo está mal' },
  { id: 'mejora', label: 'Mejora', hint: 'Algo que te gustaría que hiciera' },
  { id: 'otro', label: 'Otro', hint: 'Dudas, datos de producto…' },
] as const;

/** Captura del mapa reducida (JPEG) para adjuntar al comentario. */
function mapScreenshot(): string | undefined {
  const c = mapRef.current?.getCanvas();
  if (!c || !c.width) return undefined;
  const k = Math.min(1, 1600 / c.width);
  const out = document.createElement('canvas');
  out.width = Math.round(c.width * k);
  out.height = Math.round(c.height * k);
  out.getContext('2d')!.drawImage(c, 0, 0, out.width, out.height);
  try { return out.toDataURL('image/jpeg', 0.7); } catch { return undefined; }
}

/** Contexto automático: dónde estaba el usuario cuando escribió el comentario. */
function context() {
  const s = useStore.getState();
  const p = s.projects.find((x) => x.id === s.openProjectId);
  const sel = s.selection;
  const cam = sel?.kind === 'camera' ? p?.floors[0]?.devices.find((d) => d.id === sel.id) : undefined;
  const prod = cam ? productFor(cam) : undefined;
  return {
    view: s.view,
    projectId: p?.id,
    projectName: p?.name,
    camera: cam ? { label: cam.label, ref: prod ? refOf(prod) : cam.productId, focalMm: cam.focalMm, heightM: cam.heightM } : undefined,
    version: typeof __BUILD__ === 'string' ? __BUILD__ : 'desarrollo',
    userAgent: navigator.userAgent,
    screen: `${window.innerWidth}×${window.innerHeight}`,
  };
}

export function FeedbackButton({ dark = true }: { dark?: boolean }) {
  const [open, setOpen] = useState(false);
  if (!SERVER_MODE) return null;
  return (
    <>
      <button className={dark ? 'btn-dark' : 'flex items-center gap-1.5 font-title text-[15px] text-vt-ink hover:text-vt-red'} onClick={() => setOpen(true)} title="Cuéntanos un error o una mejora">
        {!dark && <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M4 5h16v11H9l-5 4z" /></svg>}
        Sugerencias
      </button>
      {open && <FeedbackModal onClose={() => setOpen(false)} />}
    </>
  );
}

function FeedbackModal({ onClose }: { onClose: () => void }) {
  const [kind, setKind] = useState<(typeof KINDS)[number]['id']>('error');
  const [text, setText] = useState('');
  const hasMap = !!mapRef.current && useStore.getState().view === 'editor';
  const [shot, setShot] = useState(hasMap);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = async () => {
    if (text.trim().length < 3) return setError('Cuéntanos un poco más');
    setBusy(true);
    try {
      await api('POST', '/api/feedback', { kind, text, context: context(), screenshot: shot && hasMap ? mapScreenshot() : undefined });
      useStore.getState().showToast('¡Gracias! Tu comentario ha llegado. Puedes ver su estado en «Mis comentarios».');
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="fixed inset-0 z-[70] grid place-items-center bg-slate-900/50 p-4" onClick={onClose}>
      <div className="w-full max-w-lg rounded-2xl bg-white p-6 text-slate-900 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between">
          <h2 className="text-lg font-bold">Enviar comentario</h2>
          <button onClick={onClose} className="text-xl text-slate-400">×</button>
        </div>
        <p className="mb-3 text-sm text-slate-500">Errores, cálculos raros, mejoras o datos de producto que falten. Lo leemos todo.</p>
        <div className="mb-3 grid grid-cols-3 gap-2">
          {KINDS.map((k) => (
            <button key={k.id} onClick={() => setKind(k.id)} className={`rounded-xl border-2 p-2 text-left ${kind === k.id ? 'border-vt-red bg-vt-soft' : 'border-slate-200'}`}>
              <b className="block text-sm">{k.label}</b>
              <span className="text-[11px] text-slate-500">{k.hint}</span>
            </button>
          ))}
        </div>
        <textarea
          id="feedback-text"
          autoFocus
          className="input h-32"
          placeholder={kind === 'error' ? 'Qué estabas haciendo, qué esperabas y qué ha pasado…' : 'Cuéntanos tu idea…'}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        {hasMap && (
          <label className="mt-2 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={shot} onChange={(e) => setShot(e.target.checked)} /> Adjuntar captura del mapa
          </label>
        )}
        <p className="mt-2 text-[11px] text-slate-500">Se envía también dónde estabas (proyecto, cámara seleccionada y versión) para poder reproducirlo.</p>
        {error && <div className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
        <div className="mt-4 flex justify-end gap-2">
          <button className="btn-ghost" onClick={onClose}>Cancelar</button>
          <button className="btn-primary" disabled={busy} onClick={send}>{busy ? 'Enviando…' : 'Enviar'}</button>
        </div>
      </div>
    </div>
  );
}

export interface FeedbackItem {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  kind: 'error' | 'mejora' | 'soporte' | 'otro';
  text: string;
  context: { view?: string; projectName?: string; camera?: { label: string; ref: string }; version?: string; userAgent?: string; screen?: string };
  status: 'nuevo' | 'revisando' | 'hecho' | 'descartado';
  adminNote: string;
  createdAt: string;
  updatedAt: string;
  hasScreenshot: boolean;
}

export const STATUS_LABEL: Record<FeedbackItem['status'], string> = { nuevo: 'Nuevo', revisando: 'En revisión', hecho: 'Hecho', descartado: 'Descartado' };
export const STATUS_STYLE: Record<FeedbackItem['status'], string> = {
  nuevo: 'bg-blue-100 text-blue-800',
  revisando: 'bg-amber-100 text-amber-800',
  hecho: 'bg-emerald-100 text-emerald-800',
  descartado: 'bg-slate-200 text-slate-600',
};
export const KIND_STYLE: Record<FeedbackItem['kind'], string> = { error: 'bg-red-100 text-red-700', mejora: 'bg-violet-100 text-violet-800', soporte: 'bg-amber-100 text-amber-800', otro: 'bg-slate-100 text-slate-700' };
export const KIND_LABEL: Record<FeedbackItem['kind'], string> = { error: 'Error', mejora: 'Mejora', soporte: 'Cámara sin soporte', otro: 'Otro' };
