import { useMemo, useState } from 'react';
import { SERVER_MODE } from '../../api';
import NetProductsManager from '../NetProductsManager';
import type { Floor, LinkMedium, Markup, NetLink, NetNode, Project } from '../../types';
import { useStore } from '../../store/store';
import { MEDIUM_COLOR, MEDIUM_LABEL, NET_KIND_LABEL, netProduct, netProductsOf, type NetProduct } from '../../data/network';
import { DEFAULT_SLACK, RADIO_PRACTICAL, analyzeNetwork, radioBearing, radioOf, radioRealMbps, type Issue } from '../../lib/network';
import { fmtM } from '../../lib/geo';
import { SHAPE_LABEL, shapeMeasure } from '../../lib/shapes';
import { NumField, Section, Slider } from './ui';

const km = (m: number) => (m >= 1000 ? `${(m / 1000).toLocaleString('es-ES', { maximumFractionDigits: 2 })} km` : fmtM(m, 0));

/** Importar productos: administradores en el servidor, o cualquiera en la versión local. */
function ImportLink() {
  const admin = useStore((s) => s.serverUser?.role === 'admin');
  const [open, setOpen] = useState(false);
  if (SERVER_MODE && !admin) return null;
  return (
    <>
      <button className="text-xs text-vt-red underline" onClick={() => setOpen(true)}>Importar productos desde Excel</button>
      {open && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" onClick={() => setOpen(false)}>
          <div className="card w-full max-w-lg p-5" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-title text-[18px] font-semibold text-vt-ink">Productos de comunicaciones</h3>
              <button className="text-slate-500" onClick={() => setOpen(false)} aria-label="Cerrar">✕</button>
            </div>
            <NetProductsManager />
          </div>
        </div>
      )}
    </>
  );
}

function ProductSelect({ kind, value, onChange, disabled }: { kind: NetProduct['kind']; value?: string; onChange: (id: string) => void; disabled?: boolean }) {
  useStore((s) => s.layers); // se vuelve a pintar al importar productos
  const list = netProductsOf(kind);
  return (
    <label className="block">
      <span className="label">Producto</span>
      <select className="input" disabled={disabled} value={value ?? list[0]?.id} onChange={(e) => onChange(e.target.value)}>
        {list.map((p) => (
          <option key={p.id} value={p.id}>{p.generic ? `Genérico · ${p.name}` : `${p.id} · ${p.name}`}</option>
        ))}
      </select>
      {netProduct(value)?.generic && <p className="mt-1 text-xs text-amber-700">Genérico: se concreta el modelo cuando esté en el catálogo.</p>}
      {netProduct(value)?.note && <p className="mt-1 text-xs text-slate-500">{netProduct(value)!.note}</p>}
      {!disabled && <div className="mt-1"><ImportLink /></div>}
    </label>
  );
}

function IssueList({ issues }: { issues: Issue[] }) {
  if (!issues.length) return <p className="rounded-lg bg-emerald-50 p-2 text-xs text-emerald-800">Sin problemas detectados.</p>;
  return (
    <ul className="space-y-1">
      {issues.map((i, k) => (
        <li key={k} className={`rounded-lg p-2 text-xs ${i.level === 'error' ? 'bg-red-50 text-red-800' : 'bg-amber-50 text-amber-800'}`}>{i.text}</li>
      ))}
    </ul>
  );
}

export function NodePanel({ node, project, floor, readOnly }: { node: NetNode; project: Project; floor: Floor; readOnly: boolean }) {
  const { updateNode, removeNode } = useStore.getState();
  const rep = useMemo(() => analyzeNetwork(project, floor), [project, floor]);
  const issues = rep.issues.filter((i) => i.ref === node.id || (floor.links ?? []).some((l) => l.id === i.ref && (l.a === node.id || l.b === node.id)));
  const r = radioOf(node);
  const links = (floor.links ?? []).filter((l) => l.a === node.id || l.b === node.id);
  const brg = r ? radioBearing(floor, node) : undefined;
  return (
    <>
      <Section title={NET_KIND_LABEL[node.kind]}>
        <label className="block">
          <span className="label">Nombre</span>
          <input className="input" disabled={readOnly} value={node.label} onChange={(e) => updateNode(node.id, { label: e.target.value })} />
        </label>
        <div className="mt-3">
          <ProductSelect kind={node.kind} value={node.productId} disabled={readOnly} onChange={(id) => updateNode(node.id, { productId: id })} />
        </div>
        {r?.needsAntenna && (
          <div className="mt-3">
            <ProductSelect kind="antena" value={node.antennaId} disabled={readOnly} onChange={(id) => updateNode(node.id, { antennaId: id })} />
          </div>
        )}
        <div className="mt-3">
          <Slider label={node.kind === 'radio' ? 'Altura de la antena' : 'Altura de montaje'} unit="m" min={0} max={60} step={0.5} value={node.heightM} disabled={readOnly} onChange={(v) => updateNode(node.id, { heightM: v })} />
        </div>
        {r && (
          <>
            <div className="mt-3 flex items-center justify-between gap-2 text-sm">
              <span className="text-slate-600">Orientación</span>
              <span className="flex items-center gap-1">
                {node.bearingDeg == null ? (
                  <span className="text-xs text-slate-500">automática{brg != null ? ` (${Math.round(brg)}°)` : ''}</span>
                ) : (
                  <NumField value={node.bearingDeg} min={0} max={359} disabled={readOnly} onChange={(v) => updateNode(node.id, { bearingDeg: v })} decimals={0} />
                )}
                <button className="chip" disabled={readOnly} onClick={() => updateNode(node.id, { bearingDeg: node.bearingDeg == null ? Math.round(brg ?? 0) : undefined })}>
                  {node.bearingDeg == null ? 'Fijar' : 'Auto'}
                </button>
              </span>
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 rounded-lg bg-slate-50 p-2.5 text-xs">
              <dt className="text-slate-500">Banda</dt><dd>{r.ghz < 3 ? '2,4' : '5'} GHz</dd>
              <dt className="text-slate-500">Haz</dt><dd>{r.beamDeg}°{r.gainDbi ? ` · ${r.gainDbi} dBi` : ''}</dd>
              <dt className="text-slate-500">Alcance ficha</dt><dd>{km(r.maxM)}</dd>
              <dt className="text-slate-500">Alcance práctico</dt><dd>{km(r.practicalM)}</dd>
              <dt className="text-slate-500">Caudal real</dt><dd>~{Math.round(radioRealMbps(r))} Mbps</dd>
              <dt className="text-slate-500">Modo</dt><dd>{r.mode === 'ptp' ? 'Punto a punto' : `Punto-multipunto${r.maxCpe ? ` (hasta ${r.maxCpe})` : ''}`}</dd>
            </dl>
            <p className="mt-2 text-xs text-slate-500">
              El haz morado del mapa es la apertura de la ficha hasta el alcance práctico ({Math.round(RADIO_PRACTICAL * 100)} % del de la ficha). La otra radio tiene que quedar dentro, con visión directa y la 1.ª zona de Fresnel despejada al 60 %.
            </p>
          </>
        )}
        <div className="mt-3 text-sm text-slate-600">{links.length === 1 ? '1 tramo conectado' : `${links.length} tramos conectados`}</div>
        <label className="mt-3 block">
          <span className="label">Notas</span>
          <textarea className="input" rows={2} disabled={readOnly} value={node.notes ?? ''} onChange={(e) => updateNode(node.id, { notes: e.target.value || undefined })} />
        </label>
        {!readOnly && <button className="btn-ghost mt-4 text-red-600" onClick={() => removeNode(node.id)}>Eliminar equipo</button>}
      </Section>
      <Section title="Validación">
        <IssueList issues={issues} />
      </Section>
    </>
  );
}

export function LinkPanel({ link, project, floor, readOnly }: { link: NetLink; project: Project; floor: Floor; readOnly: boolean }) {
  const { updateLink, removeLink } = useStore.getState();
  const rep = useMemo(() => analyzeNetwork(project, floor), [project, floor]);
  const li = rep.links.get(link.id);
  if (!li) return null;
  const cable = link.medium !== 'radio';
  return (
    <>
      <Section title={MEDIUM_LABEL[link.medium]} right={<span className="inline-block h-1.5 w-8 rounded" style={{ background: MEDIUM_COLOR[link.medium] }} />}>
        <div className="text-sm text-slate-600">{li.a?.label ?? '?'} ↔ {li.b?.label ?? '?'}</div>
        <div className="mt-2 flex gap-1.5">
          {(['utp', 'fibra'] as LinkMedium[]).map((m) => (
            cable && <button key={m} disabled={readOnly} className={link.medium === m ? 'chip-on' : 'chip'} onClick={() => updateLink(link.id, { medium: m, productId: `GEN-${m.toUpperCase()}` })}>{MEDIUM_LABEL[m]}</button>
          ))}
        </div>
        {cable && (
          <div className="mt-3">
            <ProductSelect kind={link.medium} value={link.productId} disabled={readOnly} onChange={(id) => updateLink(link.id, { productId: id })} />
          </div>
        )}
        <div className="mt-3 text-3xl font-bold">{cable ? fmtM(li.cableM, 0) : km(li.straightM)}</div>
        {cable && (
          <>
            <p className="text-xs text-slate-500">Recta de {fmtM(li.straightM, 1)} + {link.slackPct ?? DEFAULT_SLACK} % de holgura por el recorrido + la diferencia de alturas.</p>
            <div className="mt-2">
              <Slider label="Holgura del recorrido" unit="%" min={0} max={100} step={5} value={link.slackPct ?? DEFAULT_SLACK} disabled={readOnly} onChange={(v) => updateLink(link.id, { slackPct: v })} />
            </div>
          </>
        )}
        <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 rounded-lg bg-slate-50 p-2.5 text-xs">
          <dt className="text-slate-500">Vídeo que pasa</dt><dd>{li.mbps ? `${Math.round(li.mbps)} Mbps` : '—'}</dd>
          {li.capacityMbps != null && <><dt className="text-slate-500">Capacidad real</dt><dd>~{Math.round(li.capacityMbps)} Mbps</dd></>}
          {li.fresnelClear !== undefined && (
            <><dt className="text-slate-500">Zona de Fresnel</dt><dd>{li.fresnelClear == null ? 'sin datos de relieve' : `${Math.round(Math.max(0, Math.min(li.fresnelClear, 9.99)) * 100)} % despejada`}</dd></>
          )}
        </dl>
        <p className="mt-2 text-xs text-slate-500">El vídeo se estima con el códec de la grabación del proyecto (presupuesto) y suma las cámaras que hay detrás del tramo, camino del rack.</p>
        {!readOnly && <button className="btn-ghost mt-4 text-red-600" onClick={() => removeLink(link.id)}>Eliminar tramo</button>}
      </Section>
      <Section title="Validación">
        <IssueList issues={li.issues} />
      </Section>
    </>
  );
}

export function ShapePanel({ m, readOnly }: { m: Markup; readOnly: boolean }) {
  const { updateMarkup, removeMarkup } = useStore.getState();
  const meas = shapeMeasure(m);
  return (
    <Section title={SHAPE_LABEL[m.kind] ?? 'Figura'}>
      {meas && <div className="text-xl font-bold">{meas.text}</div>}
      <div className="mt-3 flex items-center gap-1.5">
        <span className="text-sm text-slate-600">Color</span>
        {['#1d4ed8', '#ca181a', '#16a34a', '#ea580c', '#7c3aed', '#0b1633'].map((c) => (
          <button key={c} disabled={readOnly} title={c} onClick={() => updateMarkup(m.id, { color: c })} className={`h-6 w-6 rounded-full border-2 ${(m.color ?? '#1d4ed8') === c ? 'border-slate-900' : 'border-white'}`} style={{ background: c }} />
        ))}
      </div>
      <label className="mt-3 block">
        <span className="label">Nota</span>
        <input className="input" disabled={readOnly} value={m.text ?? ''} onChange={(e) => updateMarkup(m.id, { text: e.target.value || undefined })} />
      </label>
      <p className="mt-3 text-xs text-slate-500">Arrastra los cuadrados para cambiar la forma. Es solo dibujo: no tapa la visión de las cámaras (para eso, Muro).</p>
      {!readOnly && <button className="btn-ghost mt-4 text-red-600" onClick={() => removeMarkup(m.id)}>Eliminar</button>}
    </Section>
  );
}

/** Resumen de la red en el panel del proyecto. */
export function NetworkSummary({ project, floor }: { project: Project; floor: Floor }) {
  const rep = useMemo(() => analyzeNetwork(project, floor), [project, floor]);
  const nodes = floor.nodes ?? [];
  const links = floor.links ?? [];
  const select = useStore((s) => s.select);
  if (!nodes.length && !links.length) {
    return (
      <Section title="Red de comunicaciones">
        <p className="text-sm text-slate-600">Coloca el rack, las cajas exteriores, los switches y los radioenlaces con el botón Red de la barra, y únelos con tramos de UTP, fibra o radio. El sistema calcula metros, tráfico y alcance, y valida la arquitectura.</p>
        <div className="mt-2"><ImportLink /></div>
      </Section>
    );
  }
  const errors = rep.issues.filter((i) => i.level === 'error');
  const warns = rep.issues.filter((i) => i.level === 'aviso');
  return (
    <Section title="Red de comunicaciones" right={<span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${errors.length ? 'bg-red-100 text-red-800' : warns.length ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'}`}>{errors.length ? 'REVISAR' : warns.length ? 'AVISOS' : 'OK'}</span>}>
      <ul className="space-y-0.5 text-sm text-slate-700">
        {(Object.keys(NET_KIND_LABEL) as NetNode['kind'][]).map((k) => {
          const n = nodes.filter((x) => x.kind === k).length;
          return n ? <li key={k}>{NET_KIND_LABEL[k]}: <b>{n}</b></li> : null;
        })}
        {rep.cable.map((c) => <li key={c.productId}>{MEDIUM_LABEL[c.medium]}: <b>{fmtM(c.meters, 0)}</b></li>)}
        {links.some((l) => l.medium === 'radio') && <li>{MEDIUM_LABEL.radio}: <b>{links.filter((l) => l.medium === 'radio').length}</b></li>}
      </ul>
      {rep.issues.length > 0 && (
        <ul className="mt-3 space-y-1">
          {rep.issues.slice(0, 12).map((i, k) => (
            <li key={k}>
              <button
                className={`w-full rounded-lg p-2 text-left text-xs ${i.level === 'error' ? 'bg-red-50 text-red-800' : 'bg-amber-50 text-amber-800'}`}
                onClick={() => i.ref && select(nodes.some((n) => n.id === i.ref) ? { kind: 'node', id: i.ref } : links.some((l) => l.id === i.ref) ? { kind: 'link', id: i.ref } : null)}
              >
                {i.text}
              </button>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
