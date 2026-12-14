import { useEffect, useState } from 'react';
import { availableLangs, getLang, onLang, setLang, type Lang } from '../i18n';
import { SERVER_MODE, api } from '../api';
import { useStore } from '../store/store';

/** Selector de idioma (solo salen los idiomas que tienen traducción cargada). */
export default function LangSelect({ className = '' }: { className?: string }) {
  const [lang, set] = useState(getLang());
  useEffect(() => onLang(() => set(getLang())), []);
  const langs = availableLangs();
  if (langs.length < 2) return null;
  return (
    <select
      aria-label="Idioma" title="Idioma de la interfaz (se guarda en tu usuario)"
      data-notranslate
      className={`rounded-md border border-slate-300 bg-white px-1.5 py-1 font-title text-[13px] font-semibold text-vt-ink ${className}`}
      value={lang}
      onChange={(e) => {
        const l = e.target.value as Lang;
        setLang(l);
        // Con sesión iniciada, se guarda en la cuenta del usuario
        if (SERVER_MODE && useStore.getState().serverUser) void api('PUT', '/api/me/lang', { lang: l }).catch(() => undefined);
      }}
    >
      {langs.map((l) => <option key={l.id} value={l.id}>{l.label} · {l.name}</option>)}
    </select>
  );
}
