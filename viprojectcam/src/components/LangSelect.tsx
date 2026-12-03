import { useEffect, useState } from 'react';
import { availableLangs, getLang, onLang, setLang, type Lang } from '../i18n';

/** Selector de idioma (solo salen los idiomas que tienen traducción cargada). */
export default function LangSelect({ className = '' }: { className?: string }) {
  const [lang, set] = useState(getLang());
  useEffect(() => onLang(() => set(getLang())), []);
  const langs = availableLangs();
  if (langs.length < 2) return null;
  return (
    <select
      aria-label="Idioma"
      data-notranslate
      className={`rounded-md border border-slate-300 bg-white px-1.5 py-1 font-title text-[13px] font-semibold text-vt-ink ${className}`}
      value={lang}
      onChange={(e) => setLang(e.target.value as Lang)}
    >
      {langs.map((l) => <option key={l.id} value={l.id}>{l.label} · {l.name}</option>)}
    </select>
  );
}
