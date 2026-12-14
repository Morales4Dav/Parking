import { useEffect, useRef, useState } from 'react';
import type { Project } from '../../types';
import { useStore, useCurrentUser } from '../../store/store';
import { exportBudgetXlsx } from '../../lib/excel';
import { exportProjectJson } from '../../lib/projectFile';
import { generateReport, type ReportPages } from '../../lib/report';
import { refOf, productById } from '../../data/catalog';

export default function ExportMenu({ project }: { project: Project }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const user = useCurrentUser();
  const { showToast, select } = useStore.getState();

  // «Informe»: primero el diálogo para elegir páginas y ver la vista previa
  const [dlg, setDlg] = useState(false);
  const pdf = async () => { setOpen(false); select(null); setDlg(true); };
  const run = async (pages: ReportPages, output: 'save' | 'blob') => {
    try {
      const b = await generateReport(project, user, setBusy, { pages, output });
      if (output === 'save') showToast('Informe PDF generado');
      return b;
    } catch (e) {
      showToast((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  // «3 · Informe» de la cabecera pide el PDF
  const pdfRef = useRef(pdf);
  pdfRef.current = pdf;
  useEffect(() => {
    const h = () => void pdfRef.current();
    window.addEventListener('vpc:informe', h);
    return () => window.removeEventListener('vpc:informe', h);
  }, []);

  return (
    <div className="relative">
      <button className="btn-primary" disabled={!!busy} onClick={() => setOpen(!open)}>{busy ? 'Generando…' : 'Exportar'}</button>
      {open && (
        <div className="absolute right-0 top-11 z-50 w-60 rounded-md border bg-white p-1.5 text-sm text-slate-800 shadow-xl">
          <button className="w-full rounded-lg px-3 py-2 text-left hover:bg-slate-100" onClick={pdf}><b>Informe PDF</b><div className="text-xs text-slate-500">Vista previa y elección de páginas</div></button>
          <button className="w-full rounded-lg px-3 py-2 text-left hover:bg-slate-100" onClick={() => { setOpen(false); exportBudgetXlsx(project); }}><b>Listado de material (Excel)</b></button>
          <button className="w-full rounded-lg px-3 py-2 text-left hover:bg-slate-100" onClick={() => { setOpen(false); exportProjectJson(project); }}><b>Proyecto (JSON)</b><div className="text-xs text-slate-500">Para importarlo en otro equipo</div></button>
        </div>
      )}
      {dlg && <ReportDialog project={project} onClose={() => setDlg(false)} run={run} />}
      {busy && (
        <div className="fixed inset-0 z-[90] grid place-items-center bg-slate-900/40">
          <div className="rounded-xl bg-white px-6 py-4 text-sm text-slate-800 shadow-xl">Generando informe · {busy}</div>
        </div>
      )}
    </div>
  );
}

function ReportDialog({ project, onClose, run }: {
  project: Project;
  onClose: () => void;
  run: (p: ReportPages, o: 'save' | 'blob') => Promise<Blob | undefined>;
}) {
  const cams = project.floors[0].devices;
  const [general, setGeneral] = useState(true);
  const [resumen, setResumen] = useState(true);
  const hasNet = !!(project.floors[0].nodes?.length || project.floors[0].links?.length);
  const [red, setRed] = useState(true);
  const [sel, setSel] = useState<Set<string>>(() => new Set(cams.map((c) => c.id)));
  const [url, setUrl] = useState<string | null>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const pages: ReportPages = { general, resumen, red: hasNet && red, cams: cams.filter((c) => sel.has(c.id)).map((c) => c.id) };
  const n = (general ? 1 : 0) + (resumen ? 1 : 0) + (hasNet && red ? 1 : 0) + sel.size;
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  // Si cambia la selección, la vista previa ya no vale
  const dirty = () => { setBlob(null); setUrl(null); };
  const toggle = (id: string) => { const s = new Set(sel); if (s.has(id)) s.delete(id); else s.add(id); setSel(s); dirty(); };
  const preview = async () => {
    const b = await run(pages, 'blob');
    if (b) { setBlob(b); setUrl(URL.createObjectURL(b)); }
  };
  // Al abrir, la vista previa del informe completo
  const started = useRef(false);
  useEffect(() => { if (!started.current) { started.current = true; void preview(); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const download = async () => {
    if (!blob) return void run(pages, 'save');
    const a = document.createElement('a');
    a.href = url!;
    a.download = `${(project.name || 'proyecto').replace(/[^\w\-áéíóúñÁÉÍÓÚÑ ]+/g, '_')}_informe.pdf`;
    a.click();
  };
  const chk = 'h-4 w-4 accent-[#e30613]';
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/50 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="flex h-[88vh] w-full max-w-6xl overflow-hidden rounded-xl bg-white shadow-2xl">
        <div className="flex w-72 shrink-0 flex-col border-r border-vt-line">
          <div className="border-b border-vt-line px-4 py-3">
            <div className="font-title text-[17px] font-semibold text-vt-ink">Informe PDF</div>
            <div className="text-xs text-slate-500">Elige las páginas, como al imprimir</div>
          </div>
          <div className="flex-1 space-y-1 overflow-y-auto px-4 py-3 text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" className={chk} checked={general} onChange={(e) => { setGeneral(e.target.checked); dirty(); }} /> Plano general</label>
            <label className="flex items-center gap-2"><input type="checkbox" className={chk} checked={resumen} onChange={(e) => { setResumen(e.target.checked); dirty(); }} /> Resumen y material</label>
            {hasNet && <label className="flex items-center gap-2"><input type="checkbox" className={chk} checked={red} onChange={(e) => { setRed(e.target.checked); dirty(); }} /> Red de comunicaciones</label>}
            <div className="flex items-center justify-between pt-2 text-xs font-semibold uppercase text-slate-500">
              <span>Cámaras ({sel.size}/{cams.length})</span>
              <span className="space-x-2 normal-case">
                <button className="text-vt-red" onClick={() => { setSel(new Set(cams.map((c) => c.id))); dirty(); }}>Todas</button>
                <button className="text-vt-red" onClick={() => { setSel(new Set()); dirty(); }}>Ninguna</button>
              </span>
            </div>
            {cams.map((c) => {
              const p = productById(c.productId);
              return (
                <label key={c.id} className="flex items-center gap-2">
                  <input type="checkbox" className={chk} checked={sel.has(c.id)} onChange={() => toggle(c.id)} />
                  <b className="w-9 shrink-0">{c.label}</b>
                  <span className="truncate text-xs text-slate-500">{p ? refOf(p) : c.productId}</span>
                </label>
              );
            })}
          </div>
          <div className="space-y-2 border-t border-vt-line px-4 py-3">
            <div className="text-xs text-slate-500">{n === 1 ? '1 página' : `${n} páginas`}</div>
            <button className="btn-ghost w-full" disabled={!n} onClick={preview}>{url ? 'Actualizar vista previa' : 'Vista previa'}</button>
            <button className="btn-primary w-full" disabled={!n} onClick={download}>Descargar PDF</button>
            <button className="w-full text-xs text-slate-500 hover:text-vt-ink" onClick={onClose}>Cerrar</button>
          </div>
        </div>
        <div className="flex flex-1 items-center justify-center bg-[#f1f1f1]">
          {url ? (
            <iframe title="Vista previa del informe" src={url} className="h-full w-full" />
          ) : (
            <div className="max-w-sm text-center text-sm text-slate-500">Pulsa <b>Vista previa</b> para ver el informe antes de descargarlo. Desde la vista previa también puedes imprimirlo.</div>
          )}
        </div>
      </div>
    </div>
  );
}
