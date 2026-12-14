// Extrae los textos en español de la interfaz (JSX, atributos visibles y cadenas) para el Excel de traducciones.
//   node scripts/i18n_extract.mjs > textos.json
import ts from 'typescript';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = new URL('../src', import.meta.url).pathname;
const files = [];
(function walk(d) {
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(tsx?|ts)$/.test(f) && !/\.test\.|\.d\.ts$|^data\//.test(relative(ROOT, p))) files.push(p);
  }
})(ROOT);

const SPANISH = /[áéíóúñ¿¡]|\b(el|la|los|las|de|del|que|con|por|para|una?|sin|hay|se|no|en|y|o|al|su|es|más|cámaras?|muros?|proyectos?|plano|lente|zoom|haz|zona|altura|alcance|ver|crear|añadir|guardar|eliminar|cerrar|entrar|cancelar|abrir|descargar)\b/i;
const NOT_TEXT = /^[\w./#:%-]+$|^(https?:|data:|#|\.|\/)|\b(px|py|mt|mb|ml|mr|bg-|text-|border|rounded|flex|grid|font-|w-|h-)\b/;
const ATTRS = new Set(['title', 'placeholder', 'aria-label', 'label', 'alt']);
const out = new Map();
const BRANDS = /^(Hikvision|HiLook|EasyP|Uniview|Safire Smart|Milesight|X-Security|ThermTec|Sunell|VCA|Avigilon|Pelco|AJAX.*|Davantis.*|Videologic.*|Visiotech|Viprojectcam|Mapillary|Google|Street View|Ctrl\+\w|Esc|Supr|PDF|Excel|JSON|LPR|PTZ|DORI|IR|MP|NVR)$/;
const LABEL = /^[A-ZÁÉÍÓÚÑ¿¡][a-záéíóúñü]+(?:[ ,.·:()%°/-]+[a-záéíóúñüA-Z0-9]+)*[.:…?!]?$/;
const add = (text, file, line, kind) => {
  const t = text.replace(/\s+/g, ' ').trim();
  // Una palabra suelta con mayúscula inicial («Actualizar», «Sugerencias») es texto de pantalla, no código
  const word = /^[A-ZÁÉÍÓÚÑ][a-záéíóúñü]+$/.test(t);
  if (t.length < 2 || !/[a-záéíóúñ]/i.test(t) || (NOT_TEXT.test(t) && !word) || BRANDS.test(t)) return;
  // En JSX y atributos visibles todo es texto de pantalla; en cadenas sueltas, solo lo que parece español
  if (kind === 'cadena' || kind === 'plantilla' ? !(SPANISH.test(t) || LABEL.test(t)) : false) return;
  const e = out.get(t) ?? { es: t, where: new Set(), kind };
  e.where.add(`${relative(ROOT, file)}:${line}`);
  out.set(t, e);
};

for (const file of files) {
  const src = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const lineOf = (n) => src.getLineAndCharacterOfPosition(n.getStart()).line + 1;
  const visit = (n) => {
    if (ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) return;
    if (ts.isJsxText(n)) add(n.text, file, lineOf(n), 'texto');
    else if (ts.isJsxAttribute(n) && n.initializer && ts.isStringLiteral(n.initializer)) {
      if (ATTRS.has(n.name.getText())) add(n.initializer.text, file, lineOf(n), 'atributo');
      return;
    } else if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) {
      const p = n.parent;
      const isKey = p && (ts.isPropertyAssignment(p) && p.name === n);
      const inClass = p && ts.isJsxAttribute(p) && p.name.getText() === 'className';
      if (!isKey && !inClass && !(p && ts.isElementAccessExpression(p))) add(n.text, file, lineOf(n), 'cadena');
    } else if (ts.isTemplateExpression(n)) {
      let s = n.head.text;
      n.templateSpans.forEach((sp, i) => { s += `{${i + 1}}` + sp.literal.text; });
      add(s, file, lineOf(n), 'plantilla');
    }
    ts.forEachChild(n, visit);
  };
  visit(src);
}
const list = [...out.values()].map((e) => ({ es: e.es, kind: e.kind, where: [...e.where].slice(0, 4).join(' · ') }));
list.sort((a, b) => a.where.localeCompare(b.where));
process.stdout.write(JSON.stringify(list, null, 1));
