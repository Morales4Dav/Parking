import { useState } from 'react';
import { useStore, type Layers, type Tool } from '../../store/store';

const TOOLS: { id: Tool; label: string; icon: string }[] = [
  { id: 'select', label: 'Seleccionar', icon: 'M5 3l14 8-6 2-2 6z' },
  { id: 'muro', label: 'Muro (clic en cada esquina)', icon: 'M3 8h18v8H3zM9 8v8M15 8v8M3 12h18' },
  { id: 'columna', label: 'Columna (un clic en cada una)', icon: 'M8 4h8v16H8zM6 4h12M6 20h12' },
  { id: 'regla', label: 'Regla (medir)', icon: 'M3 17L17 3l4 4L7 21zM7 13l2 2M10 10l2 2M13 7l2 2' },
  { id: 'muneco', label: 'Muñeco / objetivo', icon: 'M12 3a3 3 0 110 6 3 3 0 010-6zM6 21c0-5 2.7-8 6-8s6 3 6 8' },
  { id: 'texto', label: 'Texto', icon: 'M5 5h14M12 5v14' },
];

const LAYERS: { id: keyof Layers; label: string; disabled?: boolean }[] = [
  { id: 'dori', label: 'Zonas DORI' },
  { id: 'ir', label: 'Alcance IR' },
  { id: 'ciega', label: 'Zona ciega' },
  { id: 'sombras', label: 'Sombras de muros' },
  { id: 'analitica', label: 'Alcance analítica' },
  { id: 'cableado', label: 'Cableado (fase 2)', disabled: true },
];

export default function Toolbar({ readOnly }: { readOnly: boolean }) {
  const tool = useStore((s) => s.tool);
  const layers = useStore((s) => s.layers);
  const { setTool, toggleLayer } = useStore.getState();
  const [showLayers, setShowLayers] = useState(false);
  return (
    <>
      <div className="absolute left-3 top-3 z-10 flex flex-col gap-1 rounded-md bg-white p-1.5 shadow">
        {TOOLS.map((t) => (
          <button
            key={t.id}
            title={t.label}
            disabled={readOnly && t.id !== 'select' && t.id !== 'regla'}
            onClick={() => setTool(t.id)}
            className={`grid h-9 w-9 place-items-center rounded-lg disabled:opacity-30 ${tool === t.id ? 'bg-vt-soft text-vt-red' : 'text-slate-700 hover:bg-slate-100'}`}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"><path d={t.icon} /></svg>
          </button>
        ))}
        <div className="my-1 border-t" />
        <button
          title="Capas"
          onClick={() => setShowLayers(!showLayers)}
          className={`grid h-9 w-9 place-items-center rounded-lg ${showLayers ? 'bg-vt-soft text-vt-red' : 'text-slate-700 hover:bg-slate-100'}`}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 3l9 5-9 5-9-5zM3 13l9 5 9-5" /></svg>
        </button>
      </div>
      {showLayers && (
        <div className="absolute left-16 top-16 z-10 w-56 rounded-xl bg-white p-3 shadow-lg">
          <div className="section-title mb-2">Capas</div>
          {LAYERS.map((l) => (
            <label key={l.id} className={`flex items-center gap-2 py-1 text-sm ${l.disabled ? 'text-slate-400' : ''}`}>
              <input type="checkbox" disabled={l.disabled} checked={layers[l.id]} onChange={() => toggleLayer(l.id)} />
              {l.label}
            </label>
          ))}
        </div>
      )}
    </>
  );
}
