import type { ReactNode } from 'react';
import { useStore } from '../store/store';
import Logo from './Logo';
import UserMenu from './UserMenu';
import { FeedbackButton } from './Feedback';
import LangSelect from './LangSelect';

/** Cabecera blanca común (estilo web de Visiotech): logo, contenido central y acciones. */
export default function AppHeader({ children, right }: { children?: ReactNode; right?: ReactNode }) {
  const setView = useStore((s) => s.setView);
  const openProject = useStore((s) => s.openProject);
  return (
    <header className="relative z-20 flex h-16 shrink-0 items-center gap-6 border-b border-vt-line bg-white px-6">
      <button onClick={() => { openProject(null); setView('proyectos'); }} title="Ir a proyectos"><Logo /></button>
      {children}
      <div className="ml-auto flex items-center gap-3">
        {right}
        <LangSelect />
        <FeedbackButton dark={false} />
        <UserMenu />
      </div>
    </header>
  );
}

/** Pasos del proyecto: 1 · Plano → 2 · Material → 3 · Informe. */
export function ProjectSteps({ active, materialCount, onReport }: { active: 'plano' | 'material'; materialCount: number; onReport: () => void }) {
  const setView = useStore((s) => s.setView);
  const cls = (on: boolean) =>
    `flex h-16 items-center gap-1.5 border-b-[3px] font-title text-[16px] font-semibold ${on ? 'border-vt-red text-vt-red' : 'border-transparent text-vt-ink hover:text-vt-red'}`;
  return (
    <nav className="flex gap-7">
      <button className={cls(active === 'plano')} onClick={() => setView('editor')}>1 · Plano</button>
      <button className={cls(active === 'material')} onClick={() => setView('presupuesto')}>
        2 · Material {materialCount > 0 && <span className="badge bg-vt-soft text-vt-red2">{materialCount}</span>}
      </button>
      <button className={cls(false)} onClick={onReport} title="Genera el informe PDF">3 · Informe</button>
    </nav>
  );
}
