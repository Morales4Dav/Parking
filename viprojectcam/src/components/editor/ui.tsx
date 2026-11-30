import type { ReactNode } from 'react';
import type { Source } from '../../types';
import { SOURCE_LABEL } from '../../lib/optics';

const SRC_STYLE: Record<Source, string> = {
  ficha: 'bg-emerald-50 text-emerald-700',
  regla: 'bg-sky-50 text-sky-700',
  calculado: 'bg-amber-50 text-amber-700',
};

export const SourceBadge = ({ s }: { s: Source }) => (
  <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${SRC_STYLE[s]}`} title="Origen del dato">
    {SOURCE_LABEL[s]}
  </span>
);

export const Section = ({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) => (
  <section className="border-b px-5 py-4">
    <div className="mb-3 flex items-center justify-between">
      <h3 className="text-sm font-bold">{title}</h3>
      {right}
    </div>
    {children}
  </section>
);

export function Slider(p: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  disabled?: boolean;
  onChange: (v: number) => void;
}) {
  return (
    <label className="block">
      <div className="flex justify-between text-sm">
        <span className="text-slate-600">{p.label}</span>
        <b>{p.value.toLocaleString('es-ES', { maximumFractionDigits: 1 })} {p.unit}</b>
      </div>
      <input
        type="range"
        className="w-full accent-blue-700"
        min={p.min}
        max={p.max}
        step={p.step}
        value={p.value}
        disabled={p.disabled}
        onChange={(e) => p.onChange(parseFloat(e.target.value))}
      />
    </label>
  );
}

export const Kpi = ({ label, value, extra }: { label: string; value: ReactNode; extra?: ReactNode }) => (
  <div className="kpi">
    <span>{label}</span>
    <b>{value}</b>
    {extra}
  </div>
);
