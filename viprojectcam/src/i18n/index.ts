/**
 * Idiomas de Viprojectcam (versión ligera).
 *
 * La interfaz está escrita en español. Al elegir otro idioma, un observador recorre los textos que se ven en
 * pantalla (y los atributos title, placeholder y aria-label) y cambia cada texto en español por su traducción
 * del Excel (src/i18n/translations.json, que genera scripts/i18n_import.py). Lo que no esté traducido sale en
 * español. Los textos con datos usan {1}, {2}… («Lo que ve a {1}» ↔ «What it sees at {1}»).
 * El informe PDF y el Excel de material usan tr() directamente.
 */
import translations from './translations.json';

export type Lang = 'es' | 'en' | 'it' | 'pt' | 'de' | 'fr';
export const LANGS: { id: Lang; label: string; name: string }[] = [
  { id: 'es', label: 'ES', name: 'Español' },
  { id: 'en', label: 'EN', name: 'English' },
  { id: 'it', label: 'IT', name: 'Italiano' },
  { id: 'pt', label: 'PT', name: 'Português' },
  { id: 'de', label: 'DE', name: 'Deutsch' },
  { id: 'fr', label: 'FR', name: 'Français' },
];
const DICTS = translations as Partial<Record<Lang, Record<string, string>>>;
const KEY = 'viprojectcam-lang';

function initialLang(): Lang {
  try {
    const saved = localStorage.getItem(KEY) as Lang | null;
    if (saved && LANGS.some((l) => l.id === saved)) return saved;
  } catch { /* sin almacenamiento */ }
  const nav = (typeof navigator !== 'undefined' ? navigator.language : 'es').slice(0, 2) as Lang;
  return LANGS.some((l) => l.id === nav) && DICTS[nav] && Object.keys(DICTS[nav]!).length ? nav : 'es';
}

let lang: Lang = initialLang();
export const getLang = () => lang;
/** Idiomas con alguna traducción cargada (el español siempre). */
export const availableLangs = () => LANGS.filter((l) => l.id === 'es' || Object.keys(DICTS[l.id] ?? {}).length > 0);

/* ---------- búsqueda de traducciones ---------- */

interface Pattern { rx: RegExp; out: string }
const COUNTS = new Set(['{1} cámaras', '{1} canales', '{1} muros', '{1} columnas', '{1} páginas', '{1} bahías', '{1} proyectos']);
const patterns = new Map<Lang, Pattern[]>();
function patternsOf(l: Lang): Pattern[] {
  let list = patterns.get(l);
  if (list) return list;
  list = [];
  for (const [es, out] of Object.entries(DICTS[l] ?? {})) {
    if (!out || !/\{\d+\}/.test(es)) continue;
    // «{1} cámaras»: en los recuentos, {1} solo puede ser un número (para no confundirlo con «Todas las cámaras»)
    const countOnly = COUNTS.has(es);
    const rx = new RegExp(`^${es.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{(\d+)\}/g, (_, n) => (countOnly ? `(?<g${n}>[\\d.,]+)` : `(?<g${n}>.+?)`))}$`, 's');
    list.push({ rx, out });
  }
  // Primero los patrones más concretos (más texto fijo): «Versión {1} · {2} cámaras» antes que «Versión {1}»
  list.sort((a, b) => b.rx.source.replace(/\(\?<g\d+>[^)]*\)/g, '').length - a.rx.source.replace(/\(\?<g\d+>[^)]*\)/g, '').length);
  patterns.set(l, list);
  return list;
}

/** Traducción de un texto en español al idioma actual (o el mismo texto si no hay). */
export function tr(es: string, l: Lang = lang): string {
  if (l === 'es' || !es) return es;
  const d = DICTS[l];
  if (!d) return es;
  const t = es.trim();
  if (!t) return es;
  const exact = d[t];
  const lead = es.slice(0, es.indexOf(t));
  const trail = es.slice(es.indexOf(t) + t.length);
  if (exact) return lead + exact + trail;
  for (const p of patternsOf(l)) {
    const m = p.rx.exec(t);
    if (m) return lead + p.out.replace(/\{(\d+)\}/g, (_, n) => m.groups?.[`g${n}`] ?? '') + trail;
  }
  return es;
}

/* ---------- traducción de lo que se ve en pantalla ---------- */

const ATTRS = ['title', 'placeholder', 'aria-label'];
const originals = new WeakMap<Node, string>(); // texto en español de cada nodo
const written = new WeakMap<Node, string>(); // lo último que escribimos nosotros
const attrOriginals = new WeakMap<Element, Record<string, string>>();
const skip = (el: Element | null) => !!el?.closest('script,style,textarea,input,[contenteditable],[data-notranslate]');

function translateText(n: Text) {
  if (skip(n.parentElement)) return;
  const cur = n.data;
  if (written.get(n) !== cur) originals.set(n, cur); // React ha puesto un texto nuevo (en español)
  const es = originals.get(n) ?? cur;
  const out = tr(es);
  if (out !== cur) n.data = out;
  written.set(n, n.data);
}

function translateAttrs(el: Element) {
  // En los campos de texto se traduce el placeholder y el title (su contenido, no)
  if (el.closest('script,style,[data-notranslate]')) return;
  const orig = attrOriginals.get(el) ?? {};
  for (const a of ATTRS) {
    const v = el.getAttribute(a);
    if (v == null) continue;
    const prevOut = orig[`__${a}`];
    if (prevOut !== v) orig[a] = v; // valor nuevo puesto por la app
    const out = tr(orig[a] ?? v);
    orig[`__${a}`] = out;
    if (out !== v) el.setAttribute(a, out);
  }
  attrOriginals.set(el, orig);
}

function translateTree(root: Node) {
  if (root.nodeType === Node.TEXT_NODE) return translateText(root as Text);
  if (!(root instanceof Element)) return;
  translateAttrs(root);
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  while (w.nextNode()) {
    const n = w.currentNode;
    if (n.nodeType === Node.TEXT_NODE) translateText(n as Text);
    else translateAttrs(n as Element);
  }
}

let observer: MutationObserver | null = null;
function applying<T>(fn: () => T): T {
  observer?.disconnect();
  try {
    return fn();
  } finally {
    observer?.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }
}

/** Arranca la traducción automática de la pantalla (una vez, al iniciar la app). */
export function startI18n() {
  if (typeof document === 'undefined' || observer) return;
  observer = new MutationObserver((muts) => {
    if (lang === 'es' && !muts.length) return;
    applying(() => {
      for (const m of muts) {
        if (m.type === 'characterData') translateText(m.target as Text);
        else if (m.type === 'attributes') translateAttrs(m.target as Element);
        else m.addedNodes.forEach(translateTree);
      }
    });
  });
  document.documentElement.lang = lang;
  applying(() => translateTree(document.body));
}

/** Cambia de idioma: se guarda y se repasa toda la pantalla. */
export function setLang(l: Lang) {
  lang = l;
  try { localStorage.setItem(KEY, l); } catch { /* sin almacenamiento */ }
  document.documentElement.lang = l;
  applying(() => translateTree(document.body));
  listeners.forEach((f) => f());
}
const listeners = new Set<() => void>();
export function onLang(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
