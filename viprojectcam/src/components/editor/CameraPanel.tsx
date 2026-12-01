import type { Floor, PlacedCamera } from '../../types';
import { useStore, useOpenProject } from '../../store/store';
import { analyticsById, analyticsLabel } from '../../data/analytics';
import { compatibleAnalytics, kindOf, resolveAnalytics } from '../../lib/analytics';
import { CATEGORY_LABEL, FORM_LABEL } from '../../data/catalog';
import { cameraState } from '../../lib/scene';
import {
  DORI_COLOR, DORI_LABEL, DORI_ORDER, DORI_PPM, NIGHT_FACTOR, cardinal, nightRange, normalizeBearing, platePixels,
} from '../../lib/optics';
import { fmtM } from '../../lib/geo';
import { sideViewSvg } from '../../lib/sideView';
import { Kpi, Section, Slider, SourceBadge } from './ui';
import TargetSim from './TargetSim';

const n1 = (n: number) => n.toLocaleString('es-ES', { maximumFractionDigits: 1 });

export default function CameraPanel({ cam, floor, readOnly }: { cam: PlacedCamera; floor: Floor; readOnly: boolean }) {
  const { updateCamera, removeCamera } = useStore.getState();
  const project = useOpenProject();
  const cs = cameraState(cam, floor, project);
  if (!cs) return <div className="p-5 text-sm text-red-600">Producto {cam.productId} no encontrado en el catálogo.</div>;
  const { product: p, optics: o } = cs;
  const up = (patch: Partial<PlacedCamera>) => !readOnly && updateCamera(cam.id, patch);
  const vari = p.lens.maxMm > p.lens.minMm;
  const ro = readOnly || cam.locked;
  const maxTarget = Math.ceil(Math.max(o.dori.D, 10) * 1.1);
  const isLpr = p.category === 'lpr';

  return (
    <div>
      {/* Cabecera */}
      <div className="flex gap-3 border-b px-5 py-4">
        <div className="grid h-14 w-14 shrink-0 place-items-center rounded-xl bg-slate-100 text-xs text-slate-400">foto</div>
        <div className="min-w-0">
          <div className="text-xs font-bold uppercase tracking-wide text-slate-500">
            <span className="mr-1 rounded bg-navy px-1.5 py-0.5 text-white">{cam.label}</span>
            {p.brand} · {CATEGORY_LABEL[p.category]}
          </div>
          <div className="flex items-center gap-2">
            <div className="truncate text-lg font-bold">{p.id}</div>
            {!readOnly && (
              <button className="ml-auto shrink-0 rounded-md border px-2 py-0.5 text-xs font-semibold text-slate-700 hover:bg-slate-50" title="Copia con los mismos ajustes (Ctrl+D)" onClick={() => useStore.getState().duplicateCamera(cam.id)}>
                Duplicar
              </button>
            )}
          </div>
          {p.family && <div className="truncate text-xs text-slate-500">{p.family}</div>}
        </div>
      </div>

      {!!p.specsPending?.length && (
        <div className="mx-5 mt-4 rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-900">
          <b>Datos técnicos estimados</b> a partir de la descripción del catálogo. Pendiente de ficha: {p.specsPending.join(', ')}.
          {p.description && <div className="mt-1 text-amber-800">«{p.description}»</div>}
        </div>
      )}
      {/* Datos */}
      <div className="grid grid-cols-2 gap-2 border-b px-5 py-4">
        <Kpi label="Resolución" value={`${p.resolution.mp} MP · ${p.resolution.w}×${p.resolution.h}`} />
        <Kpi label="Sensor" value={p.category === 'termica' && p.thermal ? `${p.sensor} · ${p.thermal.w}×${p.thermal.h}` : `${p.sensor} CMOS`} />
        <Kpi label="Lente" value={vari ? `${n1(o.focalMm)} mm (${p.lens.minMm}–${p.lens.maxMm})` : `${p.lens.minMm} mm fija`} extra={<SourceBadge s={o.lensSource} />} />
        <Kpi label="Ángulo horizontal" value={`${n1(o.hfovDeg)}°`} extra={<SourceBadge s={o.hfovSource} />} />
        <Kpi label="Alcance IR" value={p.irM ? `${p.irM} m` : '—'} />
        <Kpi label="Tipo" value={`${vari ? 'Varifocal' : 'Fija'} · ${FORM_LABEL[p.form]}`} />
      </div>
      {vari && (
        <div className="border-b px-5 py-3">
          <Slider label="Focal" unit="mm" min={p.lens.minMm} max={p.lens.maxMm} step={0.1} value={o.focalMm} disabled={ro} onChange={(v) => up({ focalMm: v })} />
          <p className="text-[11px] text-slate-500">También puedes abrir o cerrar el ángulo con los tiradores cuadrados del cono.</p>
        </div>
      )}

      {/* Instalación */}
      <Section title="Instalación">
        <div className="grid grid-cols-2 gap-4">
          <Slider label="Altura" unit="m" min={1} max={15} step={0.1} value={cam.heightM} disabled={ro} onChange={(v) => up({ heightM: v })} />
          {o.usesTilt ? (
            <div>
              <Slider label="Inclinación vertical" unit="°" min={0} max={90} step={0.5} value={Math.round(o.tiltDeg * 2) / 2} disabled={ro} onChange={(v) => up({ tiltDeg: v, tiltAuto: false })} />
              <label className="flex items-center gap-1.5 text-[11px] text-slate-600" title="Apunta la cámara para que el borde superior de la imagen llegue a la distancia de detección">
                <input type="checkbox" disabled={ro} checked={o.tiltAuto} onChange={(e) => up(e.target.checked ? { tiltAuto: true } : { tiltAuto: false, tiltDeg: Math.round(o.tiltDeg) })} />
                Automática (aprovecha la distancia de detección)
              </label>
            </div>
          ) : (
            <div className="text-xs text-slate-500">PTZ: no se pide inclinación; se muestra el alcance a zoom mín. y máx.</div>
          )}
        </div>
        <div className="mt-2 flex items-center gap-2 text-sm">
          <span className="text-slate-600">Orientación</span>
          <input
            type="number"
            className="w-20 rounded border px-2 py-1 text-sm"
            value={Math.round(cam.bearingDeg)}
            disabled={ro}
            onChange={(e) => up({ bearingDeg: normalizeBearing(parseFloat(e.target.value) || 0), targetBearingDeg: undefined })}
          />
          <span className="whitespace-nowrap">° · <b>{cardinal(cam.bearingDeg)}</b></span>
          <span className="ml-auto text-right text-[11px] text-slate-500">{cam.position.lat.toFixed(6)}<br />{cam.position.lng.toFixed(6)}</span>
        </div>
        <div
          className="mt-3 overflow-hidden rounded-lg border"
          dangerouslySetInnerHTML={{
            __html: sideViewSvg({
              heightM: cam.heightM, tiltDeg: o.tiltDeg, vfovDeg: o.vfovDeg, dori: o.dori, blindM: o.blindM, farM: o.farM,
              usesTilt: o.usesTilt, targetM: cs.targetDistM, obstructed: cs.obstructed, width: 318, height: 120,
            }),
          }}
        />
        {cs.sky && (
          <div className="mt-3">
            <div className="flex justify-between text-sm">
              <span className="text-slate-600">Cielo en la imagen</span>
              <b>{Math.round(cs.sky.withWallsPct)} %</b>
            </div>
            <div className="mt-1 flex h-3 overflow-hidden rounded" title="Cielo / suelo en la altura de la imagen">
              <div className="bg-sky-300" style={{ width: `${cs.sky.withWallsPct}%` }} />
              <div className="flex-1 bg-lime-700/70" />
            </div>
            <p className="mt-1 text-[11px] text-slate-500">
              {cs.sky.withWallsPct < 0.5
                ? 'Toda la imagen es suelo: no se ve el horizonte.'
                : `Sobre suelo llano ${Math.round(cs.sky.flatPct)} %${cs.sky.blockedByWalls ? `; los muros más altos que la cámara lo reducen a ${Math.round(cs.sky.withWallsPct)} %` : ''}.`}
              {' '}Con {Math.round(o.vfovDeg / 2)}° o más de inclinación no se ve cielo.
            </p>
          </div>
        )}
        <p className="mt-1 text-[11px] text-slate-500">VFOV ≈ {n1(o.vfovDeg)}° (HFOV · pxV/pxH si la ficha no lo da).</p>
      </Section>

      {/* DORI / térmica */}
      {o.isThermal && p.thermal ? (
        <Section title="Alcance térmico · Johnson" right={<SourceBadge s={p.specsPending?.includes('johnson de ficha') ? 'calculado' : 'ficha'} />}>
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-slate-500"><th></th><th>Persona</th><th>Vehículo</th></tr></thead>
            <tbody>
              {([['Detección', 'det'], ['Reconocimiento', 'rec'], ['Identificación', 'ide']] as const).map(([l, k]) => (
                <tr key={k}><td className="py-0.5">{l}</td><td>{p.thermal!.johnson[k][0]} m</td><td>{p.thermal!.johnson[k][1]} m</td></tr>
              ))}
            </tbody>
          </table>
          <div className="mt-3 rounded-lg bg-amber-50 p-2 text-xs text-amber-800">
            Criterio Johnson del fabricante. <b>No prometer Johnson:</b> la distancia real de alarma es la de la analítica (abajo), varias veces menor.
          </div>
          <div className="mt-2 flex justify-between text-sm"><span className="text-slate-600">Zona ciega (altura {n1(cam.heightM)} m)</span><b>{fmtM(o.blindM)}</b></div>
        </Section>
      ) : (
        <Section title="DORI · EN 62676-4" right={<SourceBadge s={o.doriSource} />}>
          <ul className="space-y-1.5 text-sm">
            <li className="flex text-[11px] font-semibold uppercase text-slate-400">
              <span className="ml-auto w-14 text-right">Día</span>
              <span className="w-14 text-right" title={`mín(día × ${NIGHT_FACTOR}, IR). Factor a validar con pruebas`}>Noche*</span>
            </li>
            {DORI_ORDER.map((k) => (
              <li key={k} className="flex items-center gap-2">
                <span className="h-3 w-3 rounded-sm" style={{ background: DORI_COLOR[k] }} />
                <span>{DORI_LABEL[k]}</span>
                <span className="text-xs text-slate-500">{n1(DORI_PPM[k])} px/m</span>
                <b className="ml-auto w-14 text-right">{fmtM(o.dori[k], 0)}</b>
                <span className="w-14 text-right text-slate-600">{fmtM(nightRange(o.dori[k], p.irM), 0)}</span>
              </li>
            ))}
            <li className="flex items-center gap-2">
              <span className="h-3 w-3 rounded-sm bg-slate-400" />
              <span>Zona ciega (altura {n1(cam.heightM)} m)</span>
              <b className="ml-auto">{fmtM(o.blindM)}</b>
            </li>
            <li className="flex items-center gap-2 rounded bg-blue-50 px-2 py-1 text-xs text-blue-900">
              <span>
                Haz en el plano: {cs.shownLevel ? `hasta ${DORI_LABEL[cs.shownLevel].toLowerCase()} (${fmtM(cs.shownM, 0)})` : cs.shownM < o.reachM - 0.01 ? `hasta ${fmtM(cs.shownM, 0)}` : `completo (${fmtM(cs.shownM, 0)})`}
              </span>
              {cam.displayRange && !readOnly && (
                <button className="ml-auto font-semibold text-blue-700" onClick={() => up({ displayRange: undefined })}>Mostrar completo</button>
              )}
            </li>
            <li className="text-[11px] text-slate-500">* Noche = mín(día × {NIGHT_FACTOR}, alcance IR{p.irM ? ` ${p.irM} m` : ''}). Factor provisional, pendiente de validar con pruebas.</li>
            {Number.isFinite(o.farM) && o.farM < o.dori.D && (
              <li className="rounded bg-amber-50 px-2 py-1 text-xs text-amber-800">
                Con {n1(o.tiltDeg)}° de inclinación el borde superior de la imagen toca el suelo a {fmtM(o.farM)}: el cono se recorta ahí. Baja la inclinación o marca «Automática».
              </li>
            )}
          </ul>
        </Section>
      )}

      {/* Analítica */}
      <AnalyticsSection cs={cs} readOnly={readOnly} onChange={(a) => up({ analytics: a })} />

      {/* Objetivo */}
      <Section
        title={`Objetivo a ${fmtM(cs.targetDistM)}`}
        right={
          cs.obstructed ? (
            <span className="rounded bg-red-100 px-2 py-0.5 text-xs font-bold text-red-700">Obstruido</span>
          ) : !cs.inFov ? (
            <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-600">Fuera de campo</span>
          ) : (
            <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800">
              {cs.level ? DORI_LABEL[cs.level] : 'Sin nivel DORI'} · {Math.round(cs.ppm)} px/m
            </span>
          )
        }
      >
        <TargetSim ppm={cs.ppm} inIr={!!p.irM && cs.targetDistM <= p.irM} obstructed={cs.obstructed} outOfView={!cs.inFov} />
        <input
          type="range"
          className="mt-3 w-full accent-blue-700"
          min={0.5}
          max={maxTarget}
          step={0.5}
          value={Math.min(cs.targetDistM, maxTarget)}
          disabled={readOnly}
          onChange={(e) => up({ targetDistanceM: parseFloat(e.target.value) })}
        />
        <div className="flex justify-between text-[11px] text-slate-500"><span>0 m</span><span>Arrastra el muñeco en el mapa o aquí</span><span>{maxTarget} m</span></div>
        {isLpr && (
          <div className="mt-2 rounded-lg bg-sky-50 p-2 text-xs text-sky-900">
            Matrícula: <b>{Math.round(platePixels(cs.ppm))} px</b> ({platePixels(cs.ppm) >= 130 ? 'válida ≥ 130 px' : 'insuficiente, < 130 px'}). Asistente de carril y ángulos en fase 2.
          </div>
        )}
        <p className="mt-2 text-[11px] text-slate-500">Imagen ilustrativa: el desenfoque depende de los px/m calculados a esa distancia.</p>
      </Section>

      {/* Notas y acciones */}
      <Section title="Notas">
        <textarea
          className="input h-20"
          placeholder="Soporte, caja, observaciones de obra…"
          value={cam.notes ?? ''}
          disabled={readOnly}
          onChange={(e) => up({ notes: e.target.value })}
        />
        {!readOnly && (
          <div className="mt-3 flex gap-2">
            <button className="btn-ghost" title="Copia con los mismos ajustes (Ctrl+D)" onClick={() => useStore.getState().duplicateCamera(cam.id)}>Duplicar</button>
            <button className="btn-ghost" onClick={() => updateCamera(cam.id, { locked: !cam.locked })}>{cam.locked ? 'Desbloquear' : 'Bloquear'}</button>
            <button className="btn-ghost text-red-600" onClick={() => removeCamera(cam.id)}>Eliminar</button>
          </div>
        )}
      </Section>
    </div>
  );
}

function AnalyticsSection({ cs, readOnly, onChange }: {
  cs: NonNullable<ReturnType<typeof cameraState>>;
  readOnly: boolean;
  onChange: (a: PlacedCamera['analytics']) => void;
}) {
  const project = useOpenProject();
  const { cam, product: p, analytics: a } = cs;
  const raw = cam.analytics?.choice ?? 'proyecto';
  const choice = ['proyecto', 'ninguna', 'manual'].includes(raw) ? raw : analyticsById(raw)?.id ?? raw;
  const projId = kindOf(p) === 'termica' ? project?.analytics?.thermalId : project?.analytics?.visibleId;
  const projA = analyticsById(projId);
  const compatible = compatibleAnalytics(p);
  const resolved = resolveAnalytics(cam, p, project);
  const pendingSel = resolved.id && resolved.id !== 'manual' && !analyticsById(resolved.id)?.ref;
  return (
    <Section title="Analítica" right={a ? <span className="rounded bg-violet-100 px-2 py-0.5 text-xs font-bold text-violet-800">{fmtM(a.reachM, 0)}</span> : undefined}>
      <label className="label">¿Lleva analítica?</label>
      <select
        className="input"
        disabled={readOnly}
        value={choice}
        onChange={(e) => onChange(e.target.value === 'proyecto' ? undefined : { choice: e.target.value, manualRangeM: cam.analytics?.manualRangeM })}
      >
        <option value="proyecto">Como el proyecto ({projA ? analyticsLabel(projA) : 'sin analítica'})</option>
        <option value="ninguna">No, sin analítica</option>
        {compatible.map((x) => (
          <option key={x.id} value={x.id}>{analyticsLabel(x)}{x.ref ? '' : ' (sin datos)'}</option>
        ))}
        <option value="manual">Otra: alcance escrito a mano</option>
      </select>
      {choice === 'manual' && (
        <div className="mt-2 flex items-center gap-2">
          <input
            type="number"
            min={1}
            className="input w-28"
            disabled={readOnly}
            value={cam.analytics?.manualRangeM ?? ''}
            onChange={(e) => onChange({ choice: 'manual', manualRangeM: parseFloat(e.target.value) || undefined })}
          />
          <span className="text-sm text-slate-500">m de detección de persona</span>
        </div>
      )}
      {pendingSel && <p className="mt-2 rounded bg-amber-50 p-2 text-xs text-amber-800">Sin distancias todavía para esta analítica: se añadirán cuando tengamos su ficha.</p>}
      {a && (
        <div className="mt-3 space-y-1 text-sm">
          <div className="flex justify-between"><span className="text-slate-600">Detección de persona con analítica</span><b>{fmtM(a.rangeM, 0)}</b></div>
          {a.reachM < a.rangeM - 0.5 && (
            <div className="rounded bg-amber-50 px-2 py-1 text-xs text-amber-800">La inclinación ({n1(cs.optics.tiltDeg)}°) la recorta a {fmtM(a.reachM, 0)}: baja la inclinación para aprovecharla.</div>
          )}
          {a.product?.ref && (
            <p className="text-[11px] text-slate-500">
              {a.method === 'criterio-px'
                ? `Criterio ${a.product.vendor}: persona de 1,8 m con ≥ ${Math.round(a.pxRequired!)} px de alto, deducido de su referencia (${a.product.ref.px} px, ${a.product.ref.lensMm} mm → ${a.product.ref.rangeM} m${a.product.ref.blindM ? `, zona ciega ${a.product.ref.blindM} m` : ''}).`
                : `Escalado desde la referencia de ${a.product.vendor} (${a.product.ref.lensMm} mm, ${a.product.ref.hfovDeg}° → ${a.product.ref.rangeM} m) según el ángulo de esta cámara.`}
              {a.product.ref.conditions ? ` Condiciones: ${a.product.ref.conditions}.` : ''} Fuente: calculado a partir de la ficha de la analítica.
            </p>
          )}
          {a.method === 'manual' && <p className="text-[11px] text-slate-500">Alcance escrito a mano por el usuario.</p>}
        </div>
      )}
      {!a && !pendingSel && compatible.length === 0 && <p className="mt-2 text-xs text-slate-500">No hay analíticas para este tipo de cámara.</p>}
    </Section>
  );
}
