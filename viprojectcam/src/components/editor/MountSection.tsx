import { useState } from 'react';
import type { CameraProduct, MountOn, PlacedCamera } from '../../types';
import { api, SERVER_MODE } from '../../api';
import { useStore } from '../../store/store';
import { refOf } from '../../data/catalog';
import { ACC_LABEL, MOUNT_LABEL, POLES, accFor, chosenAcc, missingMount, recommendedAcc } from '../../lib/mounts';
import { Section } from './ui';

const webUrl = (ref: string) => `https://www.visiotechsecurity.com/es/productos/${ref.toLowerCase().replace(/\//g, '_')}-detail`;

/** Montaje de la cámara: dónde va, poste de Visiotech y soportes y cajas recomendados. */
export default function MountSection({ cam, product, readOnly, onChange }: { cam: PlacedCamera; product: CameraProduct; readOnly: boolean; onChange: (m: PlacedCamera['mount']) => void }) {
  const showToast = useStore((s) => s.showToast);
  const [sent, setSent] = useState(false);
  const m = cam.mount;
  const on = m?.on;
  const list = on ? accFor(product, on) : [];
  const rec = on ? recommendedAcc(product, on) : [];
  const chosen = chosenAcc(cam, product);
  const missing = on ? missingMount(product, on) : !product.acc || product.acc.length === 0;
  const toggle = (r: string) => onChange({ ...m!, acc: chosen.includes(r) ? chosen.filter((x) => x !== r) : [...chosen, r] });
  // Poste que sugerimos: el más bajo que llega a la altura de la cámara.
  const polePick = POLES.find((p) => p.heightM >= cam.heightM - 0.05)?.id;

  const warn = async () => {
    const ref = refOf(product);
    const where = on ? MOUNT_LABEL[on].toLowerCase() : 'sin montaje elegido';
    if (!SERVER_MODE) { showToast('El aviso solo se puede enviar desde la versión con servidor'); return; }
    try {
      await api('POST', '/api/feedback', { kind: 'soporte', text: `Cámara sin soporte recomendado: ${ref} (montaje: ${where})`, context: { camera: ref, mount: on ?? null } });
      setSent(true);
      showToast('Aviso enviado al administrador');
    } catch {
      showToast('No se ha podido enviar el aviso');
    }
  };

  return (
    <Section title="Montaje">
      <div className="grid grid-cols-4 gap-1.5">
        {(Object.keys(MOUNT_LABEL) as MountOn[]).map((k) => (
          <button key={k} disabled={readOnly} onClick={() => onChange(on === k ? undefined : { on: k, pole: k === 'poste' ? m?.pole : undefined })} className={`rounded-lg border px-1 py-1.5 text-sm ${on === k ? 'border-vt-red bg-vt-soft font-semibold text-vt-red' : 'border-slate-200 hover:bg-slate-50'}`}>
            {MOUNT_LABEL[k]}
          </button>
        ))}
      </div>
      {!on && <p className="mt-2 text-xs text-slate-500">Elige dónde va la cámara para ver los soportes y cajas que necesita.</p>}

      {on === 'poste' && (
        <div className="mt-3">
          <div className="label">Poste de Visiotech</div>
          <div className="grid grid-cols-2 gap-1.5">
            <button disabled={readOnly} onClick={() => onChange({ ...m!, pole: undefined })} className={`rounded-lg border px-2 py-1.5 text-left text-sm ${!m?.pole ? 'border-vt-red bg-vt-soft font-semibold text-vt-red' : 'border-slate-200 hover:bg-slate-50'}`}>Ya hay poste</button>
            {POLES.map((p) => (
              <button key={p.id} disabled={readOnly} onClick={() => onChange({ ...m!, pole: p.id })} className={`whitespace-nowrap rounded-lg border px-2 py-1.5 text-left text-[13px] ${m?.pole === p.id ? 'border-vt-red bg-vt-soft font-semibold text-vt-red' : 'border-slate-200 hover:bg-slate-50'}`}>
                {p.id === polePick && <span title="El más bajo que llega a la altura de la cámara">★ </span>}{p.id} <span className="whitespace-nowrap text-slate-500">· {String(p.heightM).replace('.', ',')} m</span>
              </button>
            ))}
          </div>
          {cam.heightM > 6.05 && <p className="mt-1 text-[11px] text-amber-700">La cámara está a más de 6 m: los postes de Visiotech llegan hasta 6 m.</p>}
        </div>
      )}

      {on && list.length > 0 && (
        <div className="mt-3">
          <div className="label">Soportes y cajas</div>
          <ul className="space-y-1">
            {list.map((a) => (
              <li key={a.t + a.r}>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" disabled={readOnly} checked={chosen.includes(a.r)} onChange={() => toggle(a.r)} />
                  <a href={webUrl(a.r)} target="_blank" rel="noreferrer" className="font-medium hover:underline">{a.r}</a>
                  <span className="text-xs text-slate-500">{ACC_LABEL[a.t]}</span>
                  {rec.includes(a.r) && <span className="rounded bg-green-100 px-1 text-[10px] font-bold uppercase text-green-700">Recomendado</span>}
                </label>
              </li>
            ))}
          </ul>
          {m?.acc && <button disabled={readOnly} onClick={() => onChange({ ...m, acc: undefined })} className="mt-1 text-xs text-vt-red hover:underline">Volver a los recomendados</button>}
        </div>
      )}
      {on && list.length === 0 && !missing && <p className="mt-2 text-xs text-slate-500">Se atornilla directamente: no necesita soporte.</p>}

      {missing && (
        <div className="mt-3 rounded bg-amber-50 px-2 py-2 text-xs text-amber-800">
          {on ? `No tenemos un soporte recomendado para montar esta cámara en ${MOUNT_LABEL[on].toLowerCase()}.` : 'No tenemos soportes recomendados para esta cámara.'}
          <div className="mt-1.5">
            <button disabled={sent} onClick={warn} className="btn-ghost !py-1 text-xs">{sent ? 'Aviso enviado' : 'Avisar cámara sin soporte'}</button>
          </div>
        </div>
      )}
    </Section>
  );
}
