import { useEffect, useRef, useState } from 'react';
import type { Project } from '../../types';
import { useStore, useCurrentUser } from '../../store/store';
import { exportBudgetXlsx } from '../../lib/excel';
import { exportProjectJson } from '../../lib/projectFile';
import { generateReport } from '../../lib/report';

export default function ExportMenu({ project }: { project: Project }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const user = useCurrentUser();
  const { showToast, select } = useStore.getState();

  const pdf = async () => {
    setOpen(false);
    select(null);
    try {
      await generateReport(project, user, setBusy);
      showToast('Informe PDF generado');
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
          <button className="w-full rounded-lg px-3 py-2 text-left hover:bg-slate-100" onClick={pdf}><b>Informe PDF</b><div className="text-xs text-slate-500">Plano general, resumen y una página por cámara</div></button>
          <button className="w-full rounded-lg px-3 py-2 text-left hover:bg-slate-100" onClick={() => { setOpen(false); exportBudgetXlsx(project); }}><b>Listado de material (Excel)</b></button>
          <button className="w-full rounded-lg px-3 py-2 text-left hover:bg-slate-100" onClick={() => { setOpen(false); exportProjectJson(project); }}><b>Proyecto (JSON)</b><div className="text-xs text-slate-500">Para importarlo en otro equipo</div></button>
        </div>
      )}
      {busy && (
        <div className="fixed inset-0 z-[90] grid place-items-center bg-slate-900/40">
          <div className="rounded-xl bg-white px-6 py-4 text-sm text-slate-800 shadow-xl">Generando informe · {busy}</div>
        </div>
      )}
    </div>
  );
}
