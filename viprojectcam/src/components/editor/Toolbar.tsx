import { useState } from 'react';
import { useStore, type Layers, type Tool } from '../../store/store';
import type { LinkMedium, NetKind } from '../../types';
import { MEDIUM_COLOR, MEDIUM_LABEL, NET_KIND_LABEL } from '../../data/network';

const DRAW: { id: Tool; label: string; icon: string }[] = [
  { id: 'linea', label: 'Línea (clic en cada punto, doble clic para terminar)', icon: 'M4 18L10 8l4 6 6-9' },
  { id: 'poligono', label: 'Polígono (clic en cada vértice, doble clic para cerrar)', icon: 'M12 3l8 6-3 11H7L4 9z' },
  { id: 'rectangulo', label: 'Rectángulo (dos esquinas)', icon: 'M4 6h16v12H4z' },
  { id: 'circulo', label: 'Círculo (centro y borde)', icon: 'M12 4a8 8 0 110 16 8 8 0 010-16z' },
];
const COLORS = ['#1d4ed8', '#ca181a', '#16a34a', '#ea580c', '#7c3aed', '#0b1633'];
const NET_ICON: Record<NetKind, string> = {
  rack: 'M6 3h12v18H6zM6 8h12M6 13h12M9 5.5h1M9 10.5h1M9 15.5h1',
  caja: 'M4 7h16v12H4zM4 7l3-3h10l3 3M10 12h4',
  switch: 'M3 9h18v6H3zM6 12h1M9 12h1M12 12h1M15 12h1',
  radio: 'M12 21V11M8 21h8M12 11a2 2 0 100-4 2 2 0 000 4zM7 4a7 7 0 000 10M17 4a7 7 0 010 10',
};
const NET_TOOLS: Tool[] = ['nodo', 'enlace'];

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
  { id: 'red', label: 'Red de comunicaciones' },
];

export default function Toolbar({ readOnly }: { readOnly: boolean }) {
  const tool = useStore((s) => s.tool);
  const layers = useStore((s) => s.layers);
  const netKind = useStore((s) => s.netKind);
  const linkMedium = useStore((s) => s.linkMedium);
  const drawColor = useStore((s) => s.drawColor);
  const { setTool, toggleLayer, setNetTool } = useStore.getState();
  const [showLayers, setShowLayers] = useState(false);
  const [menu, setMenu] = useState<'dibujo' | 'red' | null>(null);
  const drawOn = DRAW.some((d) => d.id === tool);
  const netOn = NET_TOOLS.includes(tool);
  const btn = (on: boolean) => `grid h-9 w-9 place-items-center rounded-lg disabled:opacity-30 ${on ? 'bg-vt-soft text-vt-red' : 'text-slate-700 hover:bg-slate-100'}`;
  const icon = (d: string) => <svg className="shrink-0" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round"><path d={d} /></svg>;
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
        <button title="Dibujo: línea, polígono, rectángulo y círculo" disabled={readOnly} onClick={() => { setMenu(menu === 'dibujo' ? null : 'dibujo'); setShowLayers(false); }} className={btn(drawOn || menu === 'dibujo')}>
          {icon('M4 20l4-1 11-11-3-3L5 16zM14 6l3 3')}
        </button>
        <button title="Red de comunicaciones: rack, caja, switch, radioenlace y tramos" disabled={readOnly} onClick={() => { setMenu(menu === 'red' ? null : 'red'); setShowLayers(false); }} className={btn(netOn || menu === 'red')}>
          {icon('M12 3v6M5 15v-3h14v3M3 15h4v5H3zM10 15h4v5h-4zM17 15h4v5h-4zM9 3h6v6H9z')}
        </button>
        <div className="my-1 border-t" />
        <button
          title="Capas"
          onClick={() => { setShowLayers(!showLayers); setMenu(null); }}
          className={`grid h-9 w-9 place-items-center rounded-lg ${showLayers ? 'bg-vt-soft text-vt-red' : 'text-slate-700 hover:bg-slate-100'}`}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 3l9 5-9 5-9-5zM3 13l9 5 9-5" /></svg>
        </button>
      </div>
      {menu === 'dibujo' && (
        <div className="absolute left-16 top-3 z-10 w-60 rounded-xl bg-white p-3 shadow-lg" style={{ top: 'calc(0.75rem + 6 * 2.5rem)' }}>
          <div className="section-title mb-2">Dibujo</div>
          <div className="grid grid-cols-4 gap-1">
            {DRAW.map((d) => (
              <button key={d.id} title={d.label} onClick={() => { setTool(d.id); setMenu(null); }} className={btn(tool === d.id)}>{icon(d.icon)}</button>
            ))}
          </div>
          <div className="mt-2 flex items-center gap-1.5">
            <span className="text-xs text-slate-500">Color</span>
            {COLORS.map((c) => (
              <button key={c} title={c} onClick={() => setNetTool({ drawColor: c })} className={`h-5 w-5 rounded-full border-2 ${drawColor === c ? 'border-slate-900' : 'border-white'}`} style={{ background: c }} />
            ))}
          </div>
        </div>
      )}
      {menu === 'red' && (
        <div className="absolute left-16 z-10 w-64 rounded-xl bg-white p-3 shadow-lg" style={{ top: 'calc(0.75rem + 7 * 2.5rem)' }}>
          <div className="section-title mb-2">Colocar equipo</div>
          <div className="grid grid-cols-2 gap-1">
            {(Object.keys(NET_KIND_LABEL) as NetKind[]).map((k) => (
              <button key={k} onClick={() => { setNetTool({ netKind: k }); setTool('nodo'); setMenu(null); }}
                className={`flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-left text-xs ${tool === 'nodo' && netKind === k ? 'bg-vt-soft text-vt-red' : 'hover:bg-slate-100'}`}>
                {icon(NET_ICON[k])}<span>{NET_KIND_LABEL[k]}</span>
              </button>
            ))}
          </div>
          <div className="section-title mb-2 mt-3">Unir con un tramo</div>
          <div className="flex flex-col gap-1">
            {(Object.keys(MEDIUM_LABEL) as LinkMedium[]).map((m) => (
              <button key={m} onClick={() => { setNetTool({ linkMedium: m }); setTool('enlace'); setMenu(null); }}
                className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs ${tool === 'enlace' && linkMedium === m ? 'bg-vt-soft text-vt-red' : 'hover:bg-slate-100'}`}>
                <span className="inline-block h-1 w-6 rounded" style={{ background: MEDIUM_COLOR[m], borderTop: m === 'radio' ? '1px dashed #fff' : undefined }} />
                {MEDIUM_LABEL[m]}
              </button>
            ))}
          </div>
          <p className="mt-2 text-[11px] leading-snug text-slate-500">Para unir, haz clic en el primer extremo (cámara o equipo) y luego en el segundo.</p>
        </div>
      )}
      {showLayers && (
        <div className="absolute left-16 top-16 z-10 w-56 rounded-xl bg-white p-3 shadow-lg">
          <div className="section-title mb-2">Capas</div>
          {LAYERS.map((l) => (
            <label key={l.id} className={`flex items-center gap-2 py-1 text-sm ${l.disabled ? 'text-slate-400' : ''}`}>
              <input type="checkbox" disabled={l.disabled} checked={l.id === 'red' ? layers.red !== false : !!layers[l.id]} onChange={() => toggleLayer(l.id)} />
              {l.label}
            </label>
          ))}
        </div>
      )}
    </>
  );
}
