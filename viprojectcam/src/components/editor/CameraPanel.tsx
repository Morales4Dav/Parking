import type { Floor, PlacedCamera } from '../../types';
import { useStore, useOpenProject } from '../../store/store';
import { analyticsById, analyticsLabel } from '../../data/analytics';
import { compatibleAnalytics, supportsAnalytics } from '../../lib/analytics';
import { CATEGORY_LABEL, FORM_LABEL, refOf } from '../../data/catalog';
import { cameraState, terrainOn } from '../../lib/scene';
import { channelHidden } from '../../lib/channels';
import {
  DORI_COLOR, DORI_LABEL, DORI_ORDER, DORI_PPM, NIGHT_FACTOR, cardinal, nightRange, normalizeBearing, platePixels,
} from '../../lib/optics';
import { fmtM } from '../../lib/geo';
import { sideViewSvg } from '../../lib/sideView';
import { Kpi, NumField, Section, Slider, SourceBadge } from './ui';
import PowerSection from './PowerSection';
import MountSection from './MountSection';
import { GENERIC_KIND_LABEL, THERMAL_RESOLUTIONS, VISIBLE_RESOLUTIONS, defaultGeneric, type GenericSpec } from '../../lib/generic';
import { SENSOR_WIDTH_MM, tiltSlider, tiltText } from '../../lib/optics';
import TargetSim from './TargetSim';
import CameraView3D from './CameraView3D';
import { BlindCoverChildNote, BlindCoverSection, ChannelsSection, StreetLinks, StreetViewFrame, TerrainInfoBox } from './CameraExtras';
import { useEffect, useState } from 'react';
import CameraIcon, { FORM_NAME } from '../CameraIcon';
import ProductThumb from '../ProductThumb';

type Tab = 'resumen' | 'instalacion' | 'alcance' | 'analitica' | 'alimentacion' | 'canales';
/** Se recuerda la pestaña al pasar de una cámara a otra. */
let lastTab: Tab = 'resumen';
let lastView: 'street' | 'sim' = 'street';

const n1 = (n: number) => n.toLocaleString('es-ES', { maximumFractionDigits: 1 });

export default function CameraPanel({ cam, floor, readOnly }: { cam: PlacedCamera; floor: Floor; readOnly: boolean }) {
  const { updateCamera, removeCamera } = useStore.getState();
  const project = useOpenProject();
  const [big, setBig] = useState(false);
  const [viewMode, setViewMode] = useState<'street' | 'sim'>(lastView);
  const setView = (v: 'street' | 'sim') => { lastView = v; setViewMode(v); };
  const [tab, setTab] = useState<Tab>(lastTab);
  // Lente seleccionada en el mapa (cámaras de varios canales): se abre su pestaña
  const selCh = useStore((st) => (st.selection?.kind === 'camera' && st.selection.id === cam.id ? st.selection.ch ?? null : null));
  useEffect(() => {
    if (selCh != null) { lastTab = 'canales'; setTab('canales'); }
  }, [selCh]);
  const cs = cameraState(cam, floor, project);
  if (!cs) return <div className="p-5 text-sm text-red-600">Producto {cam.productId} no encontrado en el catálogo.</div>;
  const { product: p, optics: o } = cs;
  const up = (patch: Partial<PlacedCamera>) => !readOnly && updateCamera(cam.id, patch);
  const vari = p.lens.maxMm > p.lens.minMm;
  const ro = readOnly || cam.locked;
  const roInstall = ro || !!cam.parentId;
  const maxTarget = Math.ceil(Math.max(o.dori.D, 10) * 1.1);
  const isLpr = p.category === 'lpr';

  const typeLabel = `${FORM_NAME[p.form]} · ${p.category === 'termica' ? 'térmica' : p.category === 'ptz' ? 'PTZ' : p.category === 'lpr' ? 'LPR' : 'IP'}`;
  /** «Lo que ve a X m»: persona y matrícula a la distancia del muñeco (con el zoom al lado si se pide). */
  const seeSection = (withZoom: boolean) => (
    <>
      <Section
        title={`Lo que ve a ${fmtM(cs.targetDistM)}`}
        right={
          cs.obstructed ? (
            <span className="rounded bg-red-100 px-2 py-0.5 text-xs font-bold text-red-700">Obstruido</span>
          ) : !cs.inFov ? (
            <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-600">{cs.outReason === 'zona ciega' ? 'En la zona ciega' : cs.outReason === 'fuera del ángulo' ? 'Fuera del ángulo' : 'Más allá del alcance'}</span>
          ) : (
            <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800">
              {cs.level ? DORI_LABEL[cs.level] : 'Sin nivel DORI'} · {Math.round(cs.ppm)} px/m
            </span>
          )
        }
      >
        {withZoom && vari && (
          <div className="mb-3 rounded-lg bg-[#f6f6f6] px-3 py-2">
            <Slider label="Zoom (focal)" unit="mm" min={p.lens.minMm} max={p.lens.maxMm} step={0.1} value={o.focalMm} disabled={ro} onChange={(v) => up({ focalMm: v })} />
            <div className="text-[11px] text-slate-500">Mueve el zoom y mira cómo cambia el objetivo a la misma distancia.</div>
          </div>
        )}
        <TargetSim ppm={cs.ppm} inIr={p.category === 'termica' || (!!p.irM && cs.targetDistM <= p.irM)} obstructed={cs.obstructed} outOfView={cs.inFov ? false : cs.outReason === 'zona ciega' ? 'En la zona ciega' : cs.outReason === 'fuera del ángulo' ? 'Fuera del ángulo' : 'Más allá del alcance'} />
        <input
          type="range"
          className="mt-3 w-full accent-[#ca181a]"
          min={0.5}
          max={maxTarget}
          step={0.5}
          value={Math.min(cs.targetDistM, maxTarget)}
          disabled={readOnly}
          onChange={(e) => up({ targetDistanceM: parseFloat(e.target.value) })}
          aria-label="Distancia del objetivo"
        />
        <div className="flex justify-between text-[11px] text-slate-500"><span>0 m</span><span>Arrastra el muñeco en el mapa o aquí</span><span>{maxTarget} m</span></div>
        <div className={`mt-2 rounded-lg p-2 text-xs ${platePixels(cs.ppm) >= 130 ? 'bg-emerald-50 text-emerald-900' : 'bg-sky-50 text-sky-900'}`}>
          Matrícula: <b>{Math.round(platePixels(cs.ppm))} px</b> de ancho · {platePixels(cs.ppm) >= 130 ? 'suficiente para lectura automática (≥ 130 px)' : platePixels(cs.ppm) >= 70 ? 'legible a ojo, insuficiente para lectura automática' : 'no legible'}
          {isLpr ? '. Asistente de carril y ángulos en fase 2.' : '.'}
        </div>
        <p className="mt-2 text-[11px] text-slate-500">Se dibuja con los píxeles que caen sobre la persona y la matrícula a esa distancia, aplicando el 70 % de detalle útil de una cámara real (factor de Kell). No incluye movimiento, lluvia ni contraluz, que en la realidad restan.</p>
      </Section>

    </>
  );

  const showAnalytics = supportsAnalytics(p) && !cam.parentId;
  const showChannels = !!p.channels?.length && !cam.parentId;
  const tabs: [Tab, string][] = [['resumen', 'Resumen'], ['instalacion', 'Instalación'], ['alcance', 'Alcance'], ...(showAnalytics ? [['analitica', 'Analítica'] as [Tab, string]] : []), ...(!cam.parentId ? [['alimentacion', 'Alimentación'] as [Tab, string]] : []), ...(showChannels ? [['canales', 'Canales'] as [Tab, string]] : [])];
  const current: Tab = tabs.some(([k]) => k === tab) ? tab : 'resumen';
  const setTabK = (k: Tab) => { lastTab = k; setTab(k); };
  const anaLabel = cs.analytics ? (cs.analytics.method === 'camara' ? 'Analítica de la cámara' : cs.analytics.product ? `${cs.analytics.product.vendor} ${cs.analytics.product.product}` : 'Analítica') : null;
  const child = floor.devices.find((d) => d.parentId === cam.id);
  // Térmica bi-espectro: su canal visible
  const visIdx = p.category === 'termica' ? (p.channels ?? []).findIndex((c) => c.kind === 'visible') : -1;
  return (
    <div className="pb-6">
      {/* Cabecera: ficha con el borde rojo, como «Producto recomendado» en la web */}
      <div className="card mx-3 mt-3 border-l-4 border-vt-red px-4 py-3.5">
        <div className="flex gap-3">
          <span title={FORM_NAME[p.form]}><ProductThumb p={p} size={56} /></span>
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs text-[#8a8a8a]">
              <span className="mr-1 rounded bg-vt-ink px-1.5 py-0.5 font-bold text-white">{cam.label}</span>
              {p.brand} · {CATEGORY_LABEL[p.category]}
            </div>
            <div className="truncate font-title text-[20px] font-semibold leading-tight text-vt-ink" title={refOf(p)}>{refOf(p)}</div>
          </div>
          {!readOnly && (
            <button className="h-7 shrink-0 rounded-md border border-slate-300 px-2 text-xs font-semibold text-vt-ink hover:border-vt-red hover:text-vt-red" title="Copia con los mismos ajustes (Ctrl+D; o Ctrl+C y Ctrl+V para pegarla donde esté el ratón)" onClick={() => useStore.getState().duplicateCamera(cam.id)}>
              Duplicar
            </button>
          )}
        </div>
        {visIdx >= 0 && !cam.parentId && (
          <label className="mt-2.5 flex items-center gap-2 rounded-md bg-[#f6f6f6] px-2.5 py-1.5 text-[13px] text-vt-ink" title="Haz del canal visible de la bi-espectro (contorno verde discontinuo)">
            <input type="checkbox" className="h-4 w-4 accent-[#e30613]" disabled={ro} checked={!channelHidden(cam, p, visIdx)} onChange={(e) => {
              const list = [...(cam.channels ?? [])];
              list[visIdx] = { ...list[visIdx], hidden: !e.target.checked };
              up({ channels: list });
            }} />
            Mostrar imagen visible en el plano
          </label>
        )}
        <div className="mt-2 flex flex-wrap gap-1.5">
          {!!p.channels?.length && <span className="badge bg-sky-100 text-sky-800">{p.channels.length + 1} CH</span>}
          {child && <span className="badge bg-emerald-100 text-emerald-800">Ángulo ciego cubierto</span>}
          {cam.corridor && <span className="badge bg-[#efefef] text-[#555]">Modo pasillo</span>}
          {anaLabel && <span className="badge bg-violet-100 text-violet-800">{anaLabel}</span>}
          {p.lpr && <span className="badge bg-sky-100 text-sky-800">Lee matrículas</span>}
          {!!p.specsPending?.length && (
            <span className="badge bg-amber-100 text-amber-800" title={`Pendiente de ficha: ${p.specsPending.join(', ')}${p.description ? ` · «${p.description}»` : ''}`}>Datos estimados</span>
          )}
        </div>
      </div>

      {cam.parentId && <div className="mx-3 mt-3 overflow-hidden rounded-md"><BlindCoverChildNote cam={cam} floor={floor} /></div>}

      <div className="tabs mx-4 mt-4 flex-wrap !gap-x-3.5 !gap-y-1 text-[14px]">
        {tabs.map(([k, l]) => (
          <button key={k} className={current === k ? 'tab-on' : 'tab'} onClick={() => setTabK(k)}>{l}</button>
        ))}
      </div>

      {current === 'resumen' && (
        <>
          {cam.generic && !cam.parentId && <GenericEditor g={cam.generic} readOnly={readOnly} onChange={(g) => up({ generic: g })} />}
      {/* 1 · Lo principal: resolución, lente, IR y tipo */}
      <div className="card mx-3 mt-3 grid grid-cols-2 gap-2 px-4 py-4">
        <Kpi label="Resolución" value={p.category === 'termica' && p.thermal ? `Térmica ${p.thermal.w}×${p.thermal.h}` : `${p.resolution.mp} MP · ${p.resolution.w}×${p.resolution.h}`} />
        <Kpi label="Lente" value={vari ? `${n1(o.focalMm)} mm (${p.lens.minMm}–${p.lens.maxMm})` : `${p.lens.minMm} mm fija`} />
        <Kpi label="Alcance IR" value={p.category === 'termica' ? <span className="text-slate-400" title="La imagen térmica no necesita infrarrojos">no aplica</span> : p.irM ? `${p.irM} m` : <span className="text-slate-400" title="La ficha no da el alcance IR">sin dato</span>} />
        <Kpi label="Tipo de cámara" value={<span className="flex items-center gap-1.5"><CameraIcon form={p.form} size={16} />{typeLabel}</span>} />
        {vari && (
          <div className="col-span-2 pt-1">
            <Slider label="Focal" unit="mm" min={p.lens.minMm} max={p.lens.maxMm} step={0.1} value={o.focalMm} disabled={ro} onChange={(v) => up({ focalMm: v })} />
          </div>
        )}
      </div>

      {/* Función de la cámara (DORI): el haz se dibuja hasta ese nivel */}
      {p.category !== 'termica' && (
        <div className="card mx-3 mt-3 px-4 py-3">
          <div className="mb-1.5 text-xs font-semibold uppercase text-slate-500">Función de la cámara</div>
          <div className="grid grid-cols-5 gap-1">
            {([[undefined, 'Completo'], ...DORI_ORDER.map((k) => [k, ROLE_SHORT[k]])] as [('D' | 'O' | 'R' | 'I') | undefined, string][]).map(([k, l]) => {
              const on = k ? cam.displayRange?.level === k : !cam.displayRange;
              return (
                <button
                  key={l}
                  disabled={ro}
                  title={k ? `${DORI_LABEL[k]}: ${n1(DORI_PPM[k])} px/m, hasta ${fmtM(o.dori[k], 0)}` : 'Todo el alcance'}
                  className={`truncate rounded-md border px-1 py-1.5 text-[11px] font-semibold ${on ? 'border-vt-red bg-vt-red text-white' : 'border-slate-300 text-vt-ink hover:border-vt-red'}`}
                  onClick={() => up({ displayRange: k ? { level: k } : undefined })}
                >
                  {l}
                  {k && <span className="block font-normal opacity-80">{fmtM(o.dori[k], 0)}</span>}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {seeSection(false)}

      {/* Vista desde la cámara */}
      {project && (
        <Section title="Vista desde la cámara" right={<button className="text-xs font-semibold text-vt-red" onClick={() => setBig(true)}>Ampliar</button>}>
          {project.base === 'mapa' && (
            <div className="tabs mb-2 !gap-4 text-[14px]">
              <button className={viewMode === 'street' ? 'tab-on' : 'tab'} onClick={() => setView('street')}>Street View</button>
              <button className={viewMode === 'sim' ? 'tab-on' : 'tab'} onClick={() => setView('sim')}>Simulada</button>
            </div>
          )}
          {viewMode === 'street' && project.base === 'mapa' ? (
            <>
              <StreetViewFrame cam={cam} tiltDeg={o.tiltDeg} hfovDeg={o.hfovDeg} height={220} />
              <p className="mt-1.5 text-[11px] text-slate-500">
                Foto real de Google Street View más cercana a la cámara, mirando hacia donde apunta ({cardinal(cam.bearingDeg)}). Está tomada a pie de calle, no a la altura de la cámara; puede que no haya foto en zonas sin calles.
              </p>
            </>
          ) : (
            <>
              <CameraView3D cs={cs} floor={floor} project={project} width={318} />
              <p className="mt-1.5 text-[11px] text-slate-500">
                Simulación con la posición, altura, inclinación y ángulos de la cámara: el suelo es {project.base === 'mapa' ? 'el satélite o el callejero' : 'el plano'} proyectado{terrainOn(project) ? ' con el relieve' : ''}, y los muros con su altura. No es una foto.
              </p>
            </>
          )}
          {project.base === 'mapa' && (
            <div className="mt-2">
              <StreetLinks cam={cam} hfovDeg={o.hfovDeg} tiltDeg={o.tiltDeg} />
            </div>
          )}
          {big && (
            <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-6" onClick={() => setBig(false)}>
              <div className="max-h-full overflow-auto rounded-xl bg-white p-4 shadow-xl" onClick={(e) => e.stopPropagation()}>
                <div className="mb-2 flex items-center gap-3">
                  <b>{cam.label} · {refOf(p)}</b>
                  <span className="text-xs text-slate-500">Altura {n1(cam.heightM)} m · inclinación {tiltText(o.tiltDeg, n1)} · {cardinal(cam.bearingDeg)}</span>
                  <button className="ml-auto rounded-md border px-2 py-0.5 text-sm" onClick={() => setBig(false)}>Cerrar</button>
                </div>
                {viewMode === 'street' && project.base === 'mapa' ? (
                  <div style={{ width: Math.min(1000, (typeof window !== 'undefined' ? window.innerWidth : 1000) - 100) }}><StreetViewFrame cam={cam} tiltDeg={o.tiltDeg} hfovDeg={o.hfovDeg} height={560} /></div>
                ) : (
                  <CameraView3D cs={cs} floor={floor} project={project} width={Math.min(1000, (typeof window !== 'undefined' ? window.innerWidth : 1000) - 100)} />
                )}
              </div>
            </div>
          )}
        </Section>
      )}

          <div className="card mx-3 mt-3 grid grid-cols-2 gap-x-4 gap-y-3 px-4 py-3.5">
            {([
              ['Altura', `${n1(cam.heightM)} m`, null],
              ['Inclinación', o.usesTilt ? tiltText(o.tiltDeg, n1) : 'PTZ', o.usesTilt && o.tiltAuto ? 'máx. útil' : null],
              [o.isThermal ? 'Detección persona' : 'Detección', fmtM(o.dori.D, 0), null],
              ['Zona ciega', o.usesTilt ? fmtM(o.blindM) : '—', null],
            ] as [string, string, string | null][]).map(([l, v, x]) => (
              <div key={l}>
                <div className="text-[11px] text-[#8a8a8a]">{l}</div>
                <b className="font-title text-[18px] text-vt-ink">{v}</b>{x && <span className="ml-1 text-[11px] font-semibold text-emerald-700">{x}</span>}
              </div>
            ))}
            {cs.analytics && (
              <div className="col-span-2 text-xs">
                <div className="flex justify-between"><span>{anaLabel}</span><b>{fmtM(cs.analytics.reachM, 0)}</b></div>
                <div className="mt-1 h-2 overflow-hidden rounded bg-slate-100"><div className="h-full bg-violet-600" style={{ width: `${Math.min(100, (cs.analytics.reachM / Math.max(o.dori.D, cs.analytics.reachM)) * 100)}%` }} /></div>
              </div>
            )}
          </div>
      {/* Más datos */}
      <Section title="Más datos">
        <div className="grid grid-cols-2 gap-2">
          <Kpi label="Sensor" value={p.category === 'termica' && p.thermal ? `${p.thermal.pitchUm} µm · ${p.thermal.w}×${p.thermal.h}` : `${p.sensor} CMOS`} />
          <Kpi label="Ángulo horizontal" value={`${n1(o.hfovDeg)}°`} extra={<SourceBadge s={o.hfovSource} />} />
          <Kpi label="Ángulo vertical" value={`${n1(o.vfovDeg)}°`} />
          <Kpi label="Coordenadas" value={<span className="text-xs">{cam.position.lat.toFixed(6)}, {cam.position.lng.toFixed(6)}</span>} />
        </div>
        {p.description && <p className="mt-2 text-[11px] text-slate-500">Catálogo: «{p.description}»</p>}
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
            <button className="btn-ghost" title="Copia con los mismos ajustes (Ctrl+D; o Ctrl+C y Ctrl+V para pegarla donde esté el ratón)" onClick={() => useStore.getState().duplicateCamera(cam.id)}>Duplicar</button>
            <button className="btn-ghost" onClick={() => updateCamera(cam.id, { locked: !cam.locked })}>{cam.locked ? 'Desbloquear' : 'Bloquear'}</button>
            <button className="btn-ghost text-red-600" onClick={() => removeCamera(cam.id)}>Eliminar</button>
          </div>
        )}
      </Section>
        </>
      )}

      {current === 'instalacion' && (
        <>
      {/* 2 · Instalación */}
      <Section title="Instalación">
        <div className="grid grid-cols-2 gap-4">
          <Slider label="Altura" unit="m" min={1} max={15} step={0.1} value={cam.heightM} disabled={roInstall} onChange={(v) => up({ heightM: v })} />
          {o.usesTilt ? (
            <div>
              <Slider label="Inclinación vertical" unit="°" min={tiltSlider(o).min} max={0} step={0.5} value={tiltSlider(o).value} disabled={roInstall} onChange={(v) => up({ tiltDeg: tiltSlider(o).toTilt(v), tiltAuto: false, tiltLimited: true })} />
              <div className="text-[11px] text-slate-500">{`0° horizontal · máxima útil a esta altura: ${tiltText(o.tiltMaxDeg, n1)}`}</div>
              <label className="flex items-center gap-1.5 text-[11px] text-slate-600" title="La inclinación más baja con la que el borde superior de la imagen aún llega a la distancia de detección; sigue a la altura">
                <input type="checkbox" disabled={roInstall} checked={o.tiltAuto} onChange={(e) => up(e.target.checked ? { tiltAuto: true } : { tiltAuto: false, tiltLimited: true, tiltDeg: Math.round(o.tiltDeg) })} />
                Máxima útil
              </label>
            </div>
          ) : (
            <div className="text-xs text-slate-500">PTZ: gira 360°. El círculo marca el alcance del IR y el haz, lo que ve con el zoom actual.</div>
          )}
        </div>
        <div className="mt-2 flex items-center gap-2 text-sm">
          <span className="text-slate-600">Orientación</span>
          <NumField value={Math.round(cam.bearingDeg)} min={0} max={360} disabled={roInstall} decimals={0} onChange={(v) => v != null && up({ bearingDeg: normalizeBearing(v), targetBearingDeg: undefined })} />
          <span className="whitespace-nowrap">° · <b>{cardinal(cam.bearingDeg)}</b></span>
        </div>
        {o.usesTilt && (
          <label className="mt-2 flex items-center gap-1.5 text-xs text-slate-600" title="La imagen se gira 90°: el haz es más estrecho y la imagen más alta (pasillos, vallas, pie de poste)">
            <input type="checkbox" disabled={roInstall} checked={!!cam.corridor} onChange={(e) => up({ corridor: e.target.checked || undefined })} />
            Modo pasillo (imagen girada 90°): {n1(o.hfovDeg)}° de ancho × {n1(o.vfovDeg)}° de alto
          </label>
        )}
        <TerrainInfoBox cs={cs} project={project} />
      </Section>
      {!cam.parentId && <MountSection cam={cam} product={p} readOnly={!!roInstall} onChange={(mt) => up({ mount: mt })} />}

      {/* 4 · Vista lateral y cielo */}
      <Section title="Vista lateral">
        <div
          className="overflow-hidden rounded-lg border"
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
              {' '}{`Por debajo de −${Math.round(o.vfovDeg / 2)}° de inclinación no se ve cielo.`}
            </p>
          </div>
        )}
        <p className="mt-1 text-[11px] text-slate-500">VFOV ≈ {n1(o.vfovDeg)}° (HFOV · pxV/pxH si la ficha no lo da).</p>
      </Section>

          {project && <BlindCoverSection cs={cs} floor={floor} project={project} readOnly={readOnly} />}
        </>
      )}

      {current === 'alcance' && (
        <>
      {seeSection(true)}
      {/* DORI / térmica */}
      {o.isThermal && p.thermal ? (
        <Section title="Alcance térmico" right={<SourceBadge s={p.specsPending?.includes('johnson de ficha') ? 'calculado' : 'ficha'} />}>
          <ul className="mb-3 space-y-1 text-sm">
            <li className="flex justify-between"><span className="text-slate-600">Johnson (teórico, 1,5 px)</span><b>{p.thermal.johnson.det[0]} m</b></li>
            <li className="flex justify-between"><span className="text-slate-600">Analítica de la propia cámara</span><b>{p.thermal.cameraAnalytics?.personM ? `${p.thermal.cameraAnalytics.personM} m` : <span className="font-normal text-slate-400">sin dato en ficha</span>}</b></li>
            <li className="flex justify-between"><span className="text-slate-600">Analítica externa elegida</span><b>{cs.analytics && cs.analytics.method !== 'camara' ? fmtM(cs.analytics.rangeM, 0) : <span className="font-normal text-slate-400">—</span>}</b></li>
          </ul>
          <div className="mb-1 text-xs font-semibold text-slate-500">Johnson del fabricante (persona / vehículo)</div>
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-slate-500"><th></th><th>Persona</th><th>Vehículo</th></tr></thead>
            <tbody>
              {([['Detección', 'det'], ['Reconocimiento', 'rec'], ['Identificación', 'ide']] as const).map(([l, k]) => (
                <tr key={k}><td className="py-0.5">{l}</td><td>{p.thermal!.johnson[k][0]} m</td><td>{p.thermal!.johnson[k][1]} m</td></tr>
              ))}
            </tbody>
          </table>
          <div className="mt-3 rounded-lg bg-amber-50 p-2 text-xs text-amber-800">
            <b>Johnson no es una distancia de alarma:</b> es cuándo la persona ocupa 1,5 px (un punto). Para comparar con Davantis o Videologic hay que usar la analítica de la propia cámara (dato de su ficha).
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
                <button className="ml-auto font-semibold text-vt-red" onClick={() => up({ displayRange: undefined })}>Mostrar completo</button>
              )}
            </li>
            <li className="text-[11px] text-slate-500">* Noche = mín(día × {NIGHT_FACTOR}, alcance IR{p.irM ? ` ${p.irM} m` : ''}). Factor provisional, pendiente de validar con pruebas.</li>
            {Number.isFinite(o.farM) && o.farM < o.dori.D && (
              <li className="rounded bg-amber-50 px-2 py-1 text-xs text-amber-800">
                {`Con ${tiltText(o.tiltDeg, n1)} de inclinación el borde superior de la imagen toca el suelo a ${fmtM(o.farM)}: el cono se recorta ahí. Acércala a la horizontal o marca «Máxima útil».`}
              </li>
            )}
          </ul>
        </Section>
      )}


        </>
      )}

      {current === 'analitica' && <AnalyticsSection cs={cs} readOnly={readOnly} onChange={(a) => up({ analytics: a })} />}

      {current === 'alimentacion' && <PowerSection cam={cam} product={p} floor={floor} readOnly={!!ro} onChange={(pw) => up({ power: pw })} />}

      {current === 'canales' && project && <ChannelsSection cs={cs} floor={floor} project={project} readOnly={readOnly} activeCh={selCh} />}
    </div>
  );
}

const ROLE_SHORT = { D: 'Detec.', O: 'Observ.', R: 'Recon.', I: 'Ident.' } as const;

function AnalyticsSection({ cs, readOnly, onChange }: {
  cs: NonNullable<ReturnType<typeof cameraState>>;
  readOnly: boolean;
  onChange: (a: PlacedCamera['analytics']) => void;
}) {
  const project = useOpenProject();
  const { cam, product: p, analytics: a } = cs;
  if (!supportsAnalytics(p)) return null; // de momento, analítica solo en térmicas
  const legacy = !!project?.analytics?.thermalId;
  const raw0 = cam.analytics?.choice ?? 'proyecto';
  const raw = raw0 === 'proyecto' && !legacy ? 'ninguna' : raw0;
  const choice = ['proyecto', 'ninguna', 'manual', 'camara'].includes(raw) ? raw : analyticsById(raw)?.id ?? raw;
  const projA = analyticsById(project?.analytics?.thermalId);
  const projLabel = project?.analytics?.thermalId === 'camara' ? 'analítica de la cámara' : projA ? analyticsLabel(projA) : 'sin analítica';
  const compatible = compatibleAnalytics(p);
  const t = p.thermal!;
  return (
    <Section title="Analítica" right={a ? <span className="rounded bg-violet-100 px-2 py-0.5 text-xs font-bold text-violet-800">{fmtM(a.reachM, 0)}</span> : undefined}>
      <label className="label">¿Lleva analítica?</label>
      <select
        className="input"
        disabled={readOnly}
        value={choice}
        onChange={(e) => onChange(e.target.value === 'proyecto' ? undefined : e.target.value === 'ninguna' && !legacy ? undefined : { choice: e.target.value, manualRangeM: cam.analytics?.manualRangeM })}
      >
        {legacy && <option value="proyecto">Como el proyecto ({projLabel})</option>}
        <option value="ninguna">No, sin analítica</option>
        <option value="camara">Analítica de la propia cámara{t.cameraAnalytics?.personM ? '' : ' (sin dato en ficha)'}</option>
        {compatible.map((x) => <option key={x.id} value={x.id}>{analyticsLabel(x)}</option>)}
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
      {a && (
        <div className="mt-3 space-y-1 text-sm">
          <div className="flex justify-between"><span className="text-slate-600">Detección de persona</span><b>{fmtM(a.rangeM, 0)}</b></div>
          {a.vehicleM && <div className="flex justify-between"><span className="text-slate-600">Detección de vehículo</span><b>{fmtM(a.vehicleM, 0)}</b></div>}
          <div className="flex justify-between"><span className="text-slate-600">Zona ciega (altura {n1(cam.heightM)} m)</span><b>{fmtM(cs.optics.blindM)}</b></div>
          {a.reachM < a.rangeM - 0.5 && (
            <div className="rounded bg-amber-50 px-2 py-1 text-xs text-amber-800">{`La inclinación (${tiltText(cs.optics.tiltDeg, n1)}) la recorta a ${fmtM(a.reachM, 0)}: acércala a la horizontal para aprovecharla.`}</div>
          )}
          {a.product && (
            <p className="text-[11px] text-slate-500">
              {a.method === 'modelo'
                ? `Dato oficial de Davantis para el modelo ${a.model!.key} (cámara a 4 m; su zona ciega: ${a.model!.blindM} m, apertura ${a.model!.hfovDeg}°).`
                : a.method === 'tabla'
                ? `Dato de la tabla de ${a.product.vendor} para esta térmica (${a.row!.lensMm} mm, ${a.row!.w}×${a.row!.h}, ${a.row!.pitchUm} µm).`
                : a.product.vendor === 'Davantis'
                ? `Esta cámara no está en el documento de distancias de Davantis: estimación con su criterio para ${t.pitchUm} µm (persona de unos ${Math.round(a.pxRequired!)} px). Confírmalo con Davantis.`
                : `Esta lente no está en la tabla de ${a.product.vendor}: calculado con su criterio para ${t.pitchUm} µm (persona de 1,8 m con unos ${Math.round(a.pxRequired!)} px de alto) y la focal de esta térmica.`}
              {a.product.conditions ? ` Condiciones: ${a.product.conditions}.` : ''} La zona ciega la calcula la app con la altura y la inclinación.
            </p>
          )}
          {a.method === 'manual' && <p className="text-[11px] text-slate-500">Alcance escrito a mano por el usuario.</p>}
          {a.method === 'camara' && <p className="text-[11px] text-slate-500">Distancia de la ficha del fabricante con la analítica integrada en la cámara.</p>}
        </div>
      )}
    </Section>
  );
}

/** Datos de una cámara genérica: los escribe el usuario y la app calcula el resto. */
function GenericEditor({ g, readOnly, onChange }: { g: GenericSpec; readOnly: boolean; onChange: (g: GenericSpec) => void }) {
  const set = (patch: Partial<GenericSpec>) => onChange({ ...g, ...patch });
  const vari = g.lensMaxMm > g.lensMinMm;
  const row = (label: string, el: JSX.Element) => (
    <label className="flex items-center justify-between gap-2 py-1 text-sm">
      <span className="text-slate-600">{label}</span>
      {el}
    </label>
  );
  const sel = 'rounded border border-slate-300 px-1.5 py-1 text-sm';
  const resKey = `${g.w}x${g.h}`;
  const tKey = g.thermal ? `${g.thermal.w}x${g.thermal.h}` : '';
  return (
    <Section title="Datos de la cámara genérica" right={<SourceBadge s="calculado" />}>
      <div className="mb-2 flex gap-1.5">
        {(['visible', 'termica', 'biespectro'] as const).map((k) => (
          <button key={k} disabled={readOnly} className={g.kind === k ? 'chip-on' : 'chip'} onClick={() => g.kind !== k && onChange({ ...defaultGeneric(k), form: g.form })}>
            {GENERIC_KIND_LABEL[k]}
          </button>
        ))}
      </div>
      {row('Forma', (
        <select className={sel} disabled={readOnly} value={g.form} onChange={(e) => set({ form: e.target.value as GenericSpec['form'] })}>
          {(['bullet', 'domo', 'turret', 'ptz', 'fisheye', 'otra'] as const).map((f) => <option key={f} value={f}>{FORM_LABEL[f]}</option>)}
        </select>
      ))}
      {g.kind !== 'visible' && g.thermal ? (
        <>
          {g.kind === 'biespectro' && <div className="mt-1 text-xs font-semibold text-slate-500">Parte térmica</div>}
          {row('Resolución térmica', (
            <select className={sel} disabled={readOnly} value={tKey} onChange={(e) => { const [w, h] = e.target.value.split('x').map(Number); set({ thermal: { ...g.thermal!, w, h }, w, h }); }}>
              {THERMAL_RESOLUTIONS.map((r) => <option key={`${r.w}x${r.h}`} value={`${r.w}x${r.h}`}>{r.w} × {r.h}</option>)}
            </select>
          ))}
          {row('Tamaño de píxel', (
            <select className={sel} disabled={readOnly} value={g.thermal.pitchUm} onChange={(e) => set({ thermal: { ...g.thermal!, pitchUm: Number(e.target.value) }, sensor: `${e.target.value} µm` })}>
              {[12, 17].map((x) => <option key={x} value={x}>{x} µm</option>)}
            </select>
          ))}
          {g.kind === 'biespectro' && g.vis && (
            <div className="mt-2 rounded-md bg-[#f6f6f6] px-2.5 py-1.5">
              <div className="text-xs font-semibold text-slate-500">Parte visible</div>
              {row('Resolución', (
                <select className={sel} disabled={readOnly} value={`${g.vis.w}x${g.vis.h}`} onChange={(e) => { const [w, h] = e.target.value.split('x').map(Number); set({ vis: { ...g.vis!, w, h } }); }}>
                  {VISIBLE_RESOLUTIONS.map((r) => <option key={`${r.w}x${r.h}`} value={`${r.w}x${r.h}`}>{r.label}</option>)}
                </select>
              ))}
              {row('Sensor', (
                <select className={sel} disabled={readOnly} value={g.vis.sensor} onChange={(e) => set({ vis: { ...g.vis!, sensor: e.target.value } })}>
                  {Object.keys(SENSOR_WIDTH_MM).map((k) => <option key={k} value={k}>{k}</option>)}
                </select>
              ))}
              {row('Focal (mm)', <NumField value={g.vis.lensMm} min={0.8} max={300} disabled={readOnly} onChange={(v) => v && set({ vis: { ...g.vis!, lensMm: v } })} />)}
              {row('Alcance IR (m)', <NumField value={g.vis.irM} min={0} max={500} allowEmpty disabled={readOnly} onChange={(v) => set({ vis: { ...g.vis!, irM: v || undefined } })} />)}
            </div>
          )}
          {g.kind === 'biespectro' && <div className="mt-2 text-xs font-semibold text-slate-500">Lente térmica</div>}
        </>
      ) : (
        <>
          {row('Resolución', (
            <select className={sel} disabled={readOnly} value={resKey} onChange={(e) => { const [w, h] = e.target.value.split('x').map(Number); set({ w, h }); }}>
              {VISIBLE_RESOLUTIONS.map((r) => <option key={`${r.w}x${r.h}`} value={`${r.w}x${r.h}`}>{r.label}</option>)}
            </select>
          ))}
          {row('Sensor', (
            <select className={sel} disabled={readOnly} value={g.sensor} onChange={(e) => set({ sensor: e.target.value })}>
              {Object.keys(SENSOR_WIDTH_MM).map((k) => <option key={k} value={k}>{k}</option>)}
            </select>
          ))}
          {row('Alcance IR (m)', <NumField value={g.irM} min={0} max={500} allowEmpty disabled={readOnly} onChange={(v) => set({ irM: v || undefined })} />)}
        </>
      )}
      <div className="mt-1 flex gap-1.5">
        {(['fija', 'varifocal'] as const).map((k) => (
          <button key={k} disabled={readOnly} className={(k === 'varifocal') === vari ? 'chip-on' : 'chip'} onClick={() => set({ lensMaxMm: k === 'fija' ? g.lensMinMm : Math.max(g.lensMinMm * 4, g.lensMinMm + 1) })}>
            {k === 'fija' ? 'Lente fija' : 'Varifocal'}
          </button>
        ))}
      </div>
      {row(vari ? 'Focal mínima (mm)' : 'Focal (mm)', <NumField value={g.lensMinMm} min={0.8} max={300} disabled={readOnly} onChange={(v) => v && set({ lensMinMm: v, lensMaxMm: vari ? Math.max(g.lensMaxMm, v + 0.1) : v })} />)}
      {vari && row('Focal máxima (mm)', <NumField value={g.lensMaxMm} min={g.lensMinMm + 0.1} max={500} disabled={readOnly} onChange={(v) => v && set({ lensMaxMm: v })} />)}
      <details className="mt-2 text-sm">
        <summary className="cursor-pointer text-xs font-semibold text-vt-red">Datos de ficha (opcional: mandan sobre el cálculo)</summary>
        {row('Ángulo horizontal a focal mín. (°)', <NumField value={g.hfovMinDeg} min={1} max={360} allowEmpty disabled={readOnly} onChange={(v) => set({ hfovMinDeg: v })} />)}
        {vari && row('Ángulo horizontal a focal máx. (°)', <NumField value={g.hfovMaxDeg} min={0.5} max={360} allowEmpty disabled={readOnly} onChange={(v) => set({ hfovMaxDeg: v })} />)}
        {g.kind === 'visible' && (
          <div className="mt-1">
            <span className="text-xs text-slate-500">DORI de ficha a focal mínima (m): rellena los cuatro</span>
            <div className="mt-1 grid grid-cols-4 gap-1">
              {(['D', 'O', 'R', 'I'] as const).map((k) => (
                <label key={k} className="text-center text-[11px] text-slate-500">
                  {k}
                  <NumField
                    className="w-full rounded border border-slate-300 px-1 py-0.5 text-right text-sm"
                    value={g.dori?.[k]}
                    min={0.5}
                    allowEmpty
                    disabled={readOnly}
                    onChange={(v) => {
                      const d = { D: g.dori?.D ?? 0, O: g.dori?.O ?? 0, R: g.dori?.R ?? 0, I: g.dori?.I ?? 0, [k]: v ?? 0 };
                      set({ dori: d.D && d.O && d.R && d.I ? d : v == null && !g.dori ? undefined : (d as GenericSpec['dori']) });
                    }}
                  />
                </label>
              ))}
            </div>
          </div>
        )}
      </details>
      <p className="mt-2 text-[11px] text-slate-500">Con estos datos la app calcula ángulo, {g.kind === 'visible' ? 'DORI' : 'Johnson y analítica'} y zona ciega.</p>
    </Section>
  );
}
