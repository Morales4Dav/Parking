import { useEffect, useState, type ReactNode } from 'react';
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
  <section className="card mx-3 mt-3 px-4 py-4">
    <div className="mb-3 flex items-center justify-between gap-2">
      <h3 className="font-title text-[16px] font-semibold text-vt-ink">{title}</h3>
      {right}
    </div>
    {children}
  </section>
);

const fmtNum = (v: number | undefined, dec = 2) => (v == null || Number.isNaN(v) ? '' : String(Math.round(v * 10 ** dec) / 10 ** dec).replace('.', ','));

/** Campo numérico que acepta coma o punto (3,5 o 3.5). Se aplica al salir del campo o con Intro. */
export function NumField(p: {
  value: number | undefined;
  onChange: (v: number | undefined) => void;
  min?: number;
  max?: number;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
  allowEmpty?: boolean;
  decimals?: number;
}) {
  const [txt, setTxt] = useState(fmtNum(p.value, p.decimals));
  useEffect(() => setTxt(fmtNum(p.value, p.decimals)), [p.value, p.decimals]);
  const commit = () => {
    const t = txt.trim().replace(',', '.');
    if (!t) return p.allowEmpty ? p.onChange(undefined) : setTxt(fmtNum(p.value, p.decimals));
    const n = parseFloat(t);
    if (Number.isNaN(n)) return setTxt(fmtNum(p.value, p.decimals));
    const c = Math.min(p.max ?? Infinity, Math.max(p.min ?? -Infinity, n));
    p.onChange(c);
    setTxt(fmtNum(c, p.decimals));
  };
  return (
    <input
      type="text"
      inputMode="decimal"
      className={p.className ?? 'w-16 rounded border border-slate-300 px-1.5 py-0.5 text-right text-sm font-semibold'}
      value={txt}
      disabled={p.disabled}
      placeholder={p.placeholder}
      onChange={(e) => setTxt(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
    />
  );
}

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
    <div className="block">
      <div className="flex items-center justify-between gap-2 text-sm">
        <span className="text-slate-600">{p.label}</span>
        <span className="flex shrink-0 items-center gap-1">
          <NumField value={p.value} min={p.min} max={p.max} disabled={p.disabled} onChange={(v) => v != null && p.onChange(v)} decimals={1} />
          <span className="text-slate-500">{p.unit}</span>
        </span>
      </div>
      <input
        type="range"
        className="w-full accent-[#ca181a]"
        min={p.min}
        max={p.max}
        step={p.step}
        value={p.value}
        disabled={p.disabled}
        onChange={(e) => p.onChange(parseFloat(e.target.value))}
        aria-label={p.label}
      />
    </div>
  );
}

export const Kpi = ({ label, value, extra }: { label: string; value: ReactNode; extra?: ReactNode }) => (
  <div className="kpi">
    <span>{label}</span>
    <b>{value}</b>
    {extra}
  </div>
);
