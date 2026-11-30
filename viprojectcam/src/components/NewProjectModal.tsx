import { useState } from 'react';
import type { BaseKind, ProjectType } from '../types';
import { useStore } from '../store/store';
import { PROJECT_TYPES } from './ProjectTypes';

export default function NewProjectModal({ onClose }: { onClose: () => void }) {
  const create = useStore((s) => s.createProject);
  const open = useStore((s) => s.openProject);
  const [name, setName] = useState('');
  const [client, setClient] = useState('');
  const [type, setType] = useState<ProjectType>('generico');
  const [base, setBase] = useState<BaseKind>('mapa');

  const submit = () => {
    const id = create({ name, client, type, base });
    onClose();
    open(id);
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/50 p-6" onClick={onClose}>
      <div className="w-full max-w-5xl rounded-2xl bg-white p-8 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-2xl font-bold">Nuevo proyecto</h2>
            <p className="text-sm text-slate-500">El tipo filtra el catálogo y las herramientas. Puedes cambiarlo después sin perder nada.</p>
          </div>
          <button onClick={onClose} className="text-xl text-slate-400 hover:text-slate-700">×</button>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-4">
          <div>
            <label className="label">Nombre del proyecto</label>
            <input autoFocus className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Planta fotovoltaica Toledo" />
          </div>
          <div>
            <label className="label">Cliente</label>
            <input className="input" value={client} onChange={(e) => setClient(e.target.value)} placeholder="Nombre del cliente" />
          </div>
        </div>

        <div className="section-title mt-6 mb-2">1 · Tipo de proyecto</div>
        <div className="grid grid-cols-4 gap-3">
          {PROJECT_TYPES.map((t) => (
            <button
              key={t.id}
              onClick={() => setType(t.id)}
              className={`relative rounded-xl border-2 p-4 text-left transition ${type === t.id ? 'border-purple-600 bg-purple-50/50' : 'border-slate-200 hover:border-slate-300'}`}
            >
              {type === t.id && <span className="absolute right-3 top-3 grid h-5 w-5 place-items-center rounded-full bg-purple-600 text-[10px] text-white">✓</span>}
              <div className={`mb-2 h-9 w-9 rounded-lg ${t.color}`} />
              <b className="block">{t.title}</b>
              <span className="block text-xs text-slate-500">{t.subtitle}</span>
              <ul className="mt-2 space-y-0.5 border-t pt-2 text-xs text-slate-700">
                {t.bullets.map((b) => <li key={b}>· {b}</li>)}
              </ul>
            </button>
          ))}
        </div>

        <div className="section-title mt-6 mb-2">2 · Sobre qué vas a diseñar</div>
        <div className="grid grid-cols-2 gap-3">
          <button onClick={() => setBase('mapa')} className={`flex items-center gap-4 rounded-xl border-2 p-4 text-left ${base === 'mapa' ? 'border-blue-600 bg-blue-50/50' : 'border-slate-200'}`}>
            <div className="h-12 w-16 rounded bg-[linear-gradient(90deg,#8b9f6b_45%,#555_45%,#555_55%,#8b9f6b_55%)]" />
            <div><b>Mapa con dirección o coordenadas</b><p className="text-sm text-slate-500">Satélite gratuito con escala real. Puedes poner tu plano encima.</p></div>
          </button>
          <button onClick={() => setBase('plano')} className={`flex items-center gap-4 rounded-xl border-2 p-4 text-left ${base === 'plano' ? 'border-blue-600 bg-blue-50/50' : 'border-slate-200'}`}>
            <div className="h-12 w-16 rounded border-2 border-slate-400 bg-slate-50" />
            <div><b>Solo plano</b><p className="text-sm text-slate-500">PDF o imagen (DWG/DXF en fase 2). Necesitamos una cota real para escalar.</p></div>
          </button>
        </div>

        <div className="mt-6 flex items-center justify-between">
          <span className="text-sm text-slate-500">Siguiente paso: {base === 'mapa' ? 'buscar la dirección' : 'subir el plano y calibrarlo'}</span>
          <div className="flex gap-2">
            <button className="btn-ghost" onClick={onClose}>Cancelar</button>
            <button className="btn-primary" onClick={submit}>Crear proyecto</button>
          </div>
        </div>
      </div>
    </div>
  );
}
