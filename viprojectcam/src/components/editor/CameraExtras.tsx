import { useEffect, useState } from 'react';
import type { Floor, PlacedCamera, Project } from '../../types';
import { useStore } from '../../store/store';
import { refOf } from '../../data/catalog';
import { channelStates, cameraState, terrainOn, type CameraState } from '../../lib/scene';
import { DORI_COLOR, DORI_LABEL, DORI_ORDER, cardinal, normalizeBearing, tiltSlider, tiltText } from '../../lib/optics';
import { fmtM } from '../../lib/geo';
import { coverTargetM } from '../../lib/blindCover';
import { terrainUnavailable } from '../../lib/terrain';
import { NumField, Section, Slider } from './ui';

const n1 = (n: number) => n.toLocaleString('es-ES', { maximumFractionDigits: 1 });

/** Canales extra (cámaras de 2 canales): cada uno con su haz, su DORI y, si va aparte, su orientación. */
export function ChannelsSection({ cs, floor, project, readOnly, activeCh = null }: { cs: CameraState; floor: Floor; project?: Project; readOnly: boolean; activeCh?: number | null }) {
  const chs = channelStates(cs, floor, project);
  if (!chs.length) return null;
  const cam = cs.cam;
  const ro = readOnly || cam.locked;
  const setCh = (i: number, patch: NonNullable<PlacedCamera['channels']>[number]) => {
    if (ro) return;
    const list = [...(cam.channels ?? [])];
    list[i] = { ...list[i], ...patch };
    useStore.getState().updateCamera(cam.id, { channels: list });
  };
  return (
    <Section title={`${chs.length + 1} canales de vídeo`} right={<span className="rounded bg-teal-100 px-2 py-0.5 text-xs font-bold text-teal-800">{chs.length + 1} CH</span>}>
      <p className="mb-2 text-[11px] text-slate-500">
        Esta cámara graba {chs.length + 1} canales: ocupa {chs.length + 1} canales en el grabador. El canal 1 es la lente principal (la de arriba).
        Haz clic en el haz de una lente en el mapa (o en su ficha aquí) para seleccionarla: se mueve arrastrando su haz y tiene sus propios tiradores de alcance y apertura.
      </p>
      {activeCh != null && (
        <button className="mb-2 text-xs font-semibold text-vt-red" onClick={() => useStore.getState().select({ kind: 'camera', id: cam.id })}>← Volver a la lente principal (canal 1)</button>
      )}
      {chs.map(({ index: i, label, st, hidden }) => {
        const spec = cs.product.channels![i];
        const o = st.optics;
        const p = st.product;
        const vari = p.lens.maxMm > p.lens.minMm;
        return (
          <div
            key={i}
            ref={(el) => { if (el && activeCh === i) el.scrollIntoView({ block: 'nearest' }); }}
            className={`mb-2 cursor-pointer rounded-lg border p-2.5 ${activeCh === i ? 'border-vt-red ring-2 ring-red-100' : 'border-teal-200 hover:border-teal-400'}`}
            onClick={(e) => { if ((e.target as HTMLElement).closest('input,button,select,label')) return; useStore.getState().select({ kind: 'camera', id: cam.id, ...(spec.linked ? {} : { ch: i }) }); }}
            title={spec.linked ? undefined : 'Selecciónala para moverla o ajustarla en el mapa'}
          >
            <div className="flex items-center gap-2">
              <b className="text-sm">{label}</b>
              {activeCh === i && <span className="badge bg-vt-soft text-vt-red2">En el mapa</span>}
              <label className="ml-auto flex items-center gap-1 text-[11px] text-slate-600">
                <input type="checkbox" disabled={ro} checked={!hidden} onChange={(e) => setCh(i, { hidden: !e.target.checked })} />
                En el plano
              </label>
            </div>
            <div className="text-[11px] text-slate-500">
              {p.resolution.mp} MP · {n1(o.hfovDeg)}° · {spec.linked ? 'mira donde el canal 1' : spec.ptz ? 'gira por su cuenta (PT)' : 'se orienta por separado'}
              {!!spec.pending?.length && <span className="ml-1 font-semibold text-amber-700" title={`Sin dato en la web: ${spec.pending.join(', ')}`}>· datos estimados</span>}
            </div>
            {!hidden && (
              <>
                {!spec.linked && (
                  <div className="mt-1.5 flex items-center gap-2 text-sm">
                    <span className="text-slate-600">Orientación</span>
                    <NumField value={Math.round(st.cam.bearingDeg)} min={0} max={360} decimals={0} disabled={ro} onChange={(v) => v != null && setCh(i, { bearingDeg: normalizeBearing(v) })} />
                    <span>° · <b>{cardinal(st.cam.bearingDeg)}</b></span>
                    <span className="text-[11px] text-slate-400">(o arrastra su haz)</span>
                  </div>
                )}
                {vari && (
                  <div className="mt-1">
                    <Slider label="Focal" unit="mm" min={p.lens.minMm} max={p.lens.maxMm} step={0.1} value={o.focalMm} disabled={ro} onChange={(v) => setCh(i, { focalMm: v })} />
                  </div>
                )}
                {!spec.linked && o.usesTilt && (
                  <div className="mt-1">
                    <Slider label="Inclinación" unit="°" min={tiltSlider(o).min} max={0} step={0.5} value={tiltSlider(o).value} disabled={ro} onChange={(v) => setCh(i, { tiltDeg: tiltSlider(o).toTilt(v), tiltAuto: false })} />
                    <label className="flex items-center gap-1.5 text-[11px] text-slate-600">
                      <input type="checkbox" disabled={ro} checked={o.tiltAuto} onChange={(e) => setCh(i, e.target.checked ? { tiltAuto: true } : { tiltAuto: false, tiltDeg: Math.round(o.tiltDeg) })} />
                      Máxima útil
                    </label>
                  </div>
                )}
                <ul className="mt-1.5 grid grid-cols-2 gap-x-3 text-xs">
                  {DORI_ORDER.map((k) => (
                    <li key={k} className="flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-sm" style={{ background: DORI_COLOR[k] }} />
                      {DORI_LABEL[k]}
                      <b className="ml-auto">{fmtM(o.dori[k], 0)}</b>
                    </li>
                  ))}
                  {o.usesTilt && <li className="col-span-2 flex justify-between text-slate-600"><span>Zona ciega</span><b>{fmtM(o.blindM)}</b></li>}
                </ul>
              </>
            )}
          </div>
        );
      })}
    </Section>
  );
}

/** Térmica: ¿cubrir el ángulo ciego con una térmica corta girada 90° en el mismo poste? */
export function BlindCoverSection({ cs, floor, project, readOnly }: { cs: CameraState; floor: Floor; project?: Project; readOnly: boolean }) {
  const cam = cs.cam;
  if (!cs.optics.isThermal || cam.parentId || !cs.optics.usesTilt) return null;
  const ro = readOnly || cam.locked;
  const child = floor.devices.find((d) => d.parentId === cam.id);
  const ccs = child ? cameraState(child, floor, project) : null;
  const need = coverTargetM(cs.optics.blindM);
  return (
    <Section title="Ángulo ciego" right={cam.blindCover ? <span className="rounded bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-800">Cubierto</span> : undefined}>
      <label className="label">¿Cubrir ángulo ciego?</label>
      <div className="flex gap-1.5">
        {[true, false].map((v) => (
          <button key={String(v)} disabled={ro} className={!!cam.blindCover === v ? 'chip-on' : 'chip'} onClick={() => useStore.getState().updateCamera(cam.id, { blindCover: v || undefined })}>
            {v ? 'Sí' : 'No'}
          </button>
        ))}
      </div>
      {!cam.blindCover && (
        <p className="mt-2 text-[11px] text-slate-500">
          Esta térmica no ve los primeros <b>{fmtM(cs.optics.blindM)}</b> desde el poste. Con «Sí» se añade en el mismo poste una térmica de 3,2 mm y 256 px girada 90° (modo pasillo) que mira hacia abajo y cierra ese hueco.
        </p>
      )}
      {cam.blindCover && ccs && (
        <div className="mt-2 space-y-1 text-sm">
          <div className="flex justify-between"><span className="text-slate-600">Cámara añadida</span><b>{refOf(ccs.product)}</b></div>
          <div className="flex justify-between"><span className="text-slate-600">Montaje</span><b>Girada 90° · {tiltText(ccs.optics.tiltDeg, n1)}</b></div>
          <div className="flex justify-between"><span className="text-slate-600">Cubre en el suelo</span><b>de {fmtM(ccs.optics.blindM)} a {Number.isFinite(ccs.optics.farM) ? fmtM(ccs.optics.farM) : '∞'}</b></div>
          <div className="flex justify-between"><span className="text-slate-600">Zona ciega de la principal</span><b>{fmtM(cs.optics.blindM)}</b></div>
          {ccs.optics.farM >= cs.optics.blindM ? (
            <div className="rounded bg-emerald-50 px-2 py-1 text-xs text-emerald-900">
              Ángulo ciego cerrado{ccs.optics.blindM < 0.5 ? ' desde el mismo pie del poste' : ` (quedan ${fmtM(ccs.optics.blindM)} justo bajo el poste)`}. Se solapa con la principal hasta {fmtM(need)}.
            </div>
          ) : (
            <div className="rounded bg-amber-50 px-2 py-1 text-xs text-amber-800">
              No llega a cerrar el hueco: cubre hasta {fmtM(ccs.optics.farM)} y la principal empieza a ver a {fmtM(cs.optics.blindM)}. Sube la altura o baja la inclinación de la principal.
            </div>
          )}
          <p className="text-[11px] text-slate-500">
            Va en el mismo poste y con la misma orientación; se mueve con la principal. Girarla 90° (modo pasillo) pone el lado largo del sensor en vertical: {n1(ccs.optics.vfovDeg)}° de alto en lugar de {n1(ccs.optics.hfovDeg)}°, para ver casi desde la vertical del poste hasta lejos. Sale en el presupuesto como una cámara más{ccs.analytics ? ' y cuenta como canal de analítica' : ''}.
          </p>
          {!readOnly && (
            <button className="text-xs font-semibold text-vt-red" onClick={() => useStore.getState().select({ kind: 'camera', id: child!.id })}>Ver la cámara del ángulo ciego</button>
          )}
        </div>
      )}
    </Section>
  );
}

/** Aviso en la cámara auxiliar del ángulo ciego. */
export function BlindCoverChildNote({ cam, floor }: { cam: PlacedCamera; floor: Floor }) {
  const parent = floor.devices.find((d) => d.id === cam.parentId);
  return (
    <div className="border-b bg-emerald-50 px-5 py-3 text-xs text-emerald-900">
      <b>Cámara de ángulo ciego{parent ? ` de ${parent.label}` : ''}.</b> Va en su mismo poste, girada 90° (modo pasillo) y apuntando hacia abajo para cerrar su zona ciega. La altura, la orientación y la inclinación las pone la principal.
      {parent && (
        <button className="ml-1 font-semibold text-emerald-800 underline" onClick={() => useStore.getState().select({ kind: 'camera', id: parent.id })}>
          Ir a {parent.label}
        </button>
      )}
    </div>
  );
}

/** Relieve: altitud y efecto de la pendiente en la zona ciega y el alcance. */
export function TerrainInfoBox({ cs, project }: { cs: CameraState; project?: Project }) {
  if (!project || project.base !== 'mapa') return null;
  if (project.terrain === false) return <p className="mt-2 text-[11px] text-slate-500">Relieve del terreno desactivado en el proyecto (suelo llano).</p>;
  if (!terrainOn(project)) return <p className="mt-2 text-[11px] text-slate-500">Con el fondo «Plano» o «En blanco» el suelo se toma llano: el relieve solo se usa con «Mapa» o «Satélite».</p>;
  const t = cs.terrain;
  if (!t) {
    return (
      <p className="mt-2 text-[11px] text-slate-500">
        {terrainUnavailable() ? 'No se ha podido descargar el relieve (sin conexión): se calcula con suelo llano.' : 'Descargando el relieve del terreno…'}
      </p>
    );
  }
  const o = cs.optics;
  const dBlind = o.blindM - t.flatBlindM;
  const farTxt = Number.isFinite(o.farM) ? `toca el suelo en ${fmtM(o.farM)}` : 'no toca el suelo (se ve el horizonte)';
  const slope = (() => {
    const D = Math.min(o.reachM, t.ray.d[t.ray.d.length - 1]);
    const k = t.ray.d.findIndex((d) => d >= D);
    const g = t.ray.g[k < 0 ? t.ray.g.length - 1 : k];
    return D > 5 ? (g / D) * 100 : 0;
  })();
  return (
    <div className="mt-2 space-y-1 rounded-lg bg-stone-50 p-2 text-xs text-stone-800">
      <div className="flex justify-between"><span>Altitud del suelo</span><b>{Math.round(t.groundM)} m s. n. m.</b></div>
      <div className="flex justify-between"><span>Cámara</span><b>{Math.round(t.groundM + cs.cam.heightM)} m s. n. m.</b></div>
      <div className="flex justify-between">
        <span>Pendiente media en el eje</span>
        <b>{Math.abs(slope) < 0.5 ? 'llano' : `${slope > 0 ? 'sube' : 'baja'} ${n1(Math.abs(slope))} %`}</b>
      </div>
      {o.usesTilt && Math.abs(dBlind) > 0.3 && (
        <div>Con el relieve, la zona ciega es {fmtM(o.blindM)} (en llano serían {fmtM(t.flatBlindM)}) y el borde superior {farTxt}.</div>
      )}
      {t.hiddenFromM != null && <div className="font-semibold text-red-700">Una loma tapa a una persona en el eje a partir de {fmtM(t.hiddenFromM)}. En el plano, las zonas tapadas por el relieve van rayadas.</div>}
      <TerrainProfile cs={cs} />
      <div className="text-[10px] text-stone-500">Modelo de elevaciones EU-DEM (~25 m). No incluye edificios ni árboles: márcalos con muros.</div>
    </div>
  );
}

/** Perfil del terreno en el eje de la cámara, con los rayos superior e inferior. */
function TerrainProfile({ cs }: { cs: CameraState }) {
  const t = cs.terrain!;
  const o = cs.optics;
  const W = 300;
  const H = 90;
  const maxD = Math.min(t.ray.d[t.ray.d.length - 1], Math.max(o.reachM * 1.1, o.blindM * 1.5, 20));
  const pts = t.ray.d.map((d, k) => [d, t.ray.g[k]] as const).filter(([d]) => d <= maxD);
  const eye = cs.cam.heightM;
  const ys = [0, eye, ...pts.map(([, g]) => g)];
  const yMin = Math.min(...ys) - 1;
  const yMax = Math.max(...ys) + 2;
  const X = (d: number) => 4 + (d / maxD) * (W - 8);
  const Y = (z: number) => H - 4 - ((z - yMin) / (yMax - yMin)) * (H - 8);
  const ground = `M${X(0)},${Y(0)} ` + pts.map(([d, g]) => `L${X(d)},${Y(g)}`).join(' ') + ` L${X(maxD)},${H} L${X(0)},${H} Z`;
  const ray = (a: number) => {
    const hit = Math.min(a >= 90 ? 0 : (() => {
      const tt = Math.tan((a * Math.PI) / 180);
      for (const [d, g] of pts) if (eye - d * tt <= g) return d;
      return maxD;
    })(), maxD);
    return `M${X(0)},${Y(eye)} L${X(hit)},${Y(eye - hit * Math.tan((a * Math.PI) / 180))}`;
  };
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="mt-1 w-full rounded border border-stone-200 bg-white" aria-label="Perfil del terreno">
      <path d={ground} fill="#a8a29e" fillOpacity={0.45} stroke="#57534e" strokeWidth={1} />
      <line x1={X(0)} y1={Y(0)} x2={X(0)} y2={Y(eye)} stroke="#0b1633" strokeWidth={2.5} />
      {o.usesTilt && <path d={ray(o.tiltDeg + o.vfovDeg / 2)} stroke="#1e3a8a" strokeWidth={1} fill="none" />}
      {o.usesTilt && <path d={ray(o.tiltDeg - o.vfovDeg / 2)} stroke="#1e3a8a" strokeWidth={1} fill="none" />}
      {pts.map(([d, g], k) => (!t.ray.visible[k] ? <rect key={k} x={X(d) - 1} y={Y(g) - 3} width={2.5} height={3} fill="#dc2626" /> : null))}
      <text x={W - 4} y={11} textAnchor="end" fontSize={9} fill="#57534e">{fmtM(maxD, 0)} · rojo: tapado por el relieve</text>
    </svg>
  );
}

/** Enlaces a fotos de calle reales cerca de la cámara (se abren en otra pestaña). */
export function StreetLinks({ cam, hfovDeg, tiltDeg }: { cam: PlacedCamera; hfovDeg: number; tiltDeg: number }) {
  const { lat, lng } = cam.position;
  const mapillary = `https://www.mapillary.com/app/?lat=${lat.toFixed(6)}&lng=${lng.toFixed(6)}&z=19&focus=map`;
  const google = `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${lat.toFixed(6)},${lng.toFixed(6)}&heading=${Math.round(normalizeBearing(cam.bearingDeg))}&pitch=${Math.round(-Math.min(tiltDeg, 89))}&fov=${Math.round(Math.min(Math.max(hfovDeg, 10), 100))}`;
  return (
    <div className="flex flex-wrap gap-1.5">
      <a className="chip" href={mapillary} target="_blank" rel="noreferrer noopener" title="Fotos de calle de Mapillary cerca de la cámara (gratis; cobertura irregular)">Fotos Mapillary ↗</a>
      <a className="chip" href={google} target="_blank" rel="noreferrer noopener" title="Street View de Google en la posición de la cámara, mirando hacia donde apunta">Street View ↗</a>
    </div>
  );
}

/**
 * Street View de Google incrustado (el «Insertar mapa» público de Google Maps: sin clave ni coste) en la
 * posición de la cámara y mirando hacia donde apunta. Google elige la foto de calle más cercana.
 * El zoom de la foto sigue al ángulo horizontal de la cámara (lente o zoom elegido), así se ve más o
 * menos lo que verá la cámara; con − / + se puede abrir o cerrar a mano.
 */
export function StreetViewFrame({ cam, tiltDeg, hfovDeg, height }: { cam: PlacedCamera; tiltDeg: number; hfovDeg?: number; height: number }) {
  const { lat, lng } = cam.position;
  const heading = Math.round(normalizeBearing(cam.bearingDeg));
  const pitch = -Math.round(Math.min(Math.max(tiltDeg, 0) / 2, 12));
  const [manual, setManual] = useState<number | null>(null);
  useEffect(() => setManual(null), [hfovDeg]);
  const fov = Math.min(110, Math.max(4, manual ?? hfovDeg ?? 100));
  // Zoom del visor de Google: campo de visión = 180° / 2^zoom
  const zoom = Math.log2(180 / fov);
  const want = `https://www.google.com/maps/embed?pb=!6m7!1m6!2m2!1d${lat.toFixed(6)}!2d${lng.toFixed(6)}!3f${heading}!4f${pitch}!5f${zoom.toFixed(3)}`;
  // Se recarga cuando dejas de mover la cámara (no en cada grado al girarla)
  const [src, setSrc] = useState(want);
  useEffect(() => {
    const t = setTimeout(() => setSrc(want), 700);
    return () => clearTimeout(t);
  }, [want]);
  const step = (k: number) => setManual(Math.round(Math.min(110, Math.max(4, fov * k))));
  return (
    <div className="relative">
      <iframe
        key={src}
        title="Street View"
        src={src}
        className="w-full rounded-lg border bg-slate-200"
        style={{ height }}
        loading="lazy"
        referrerPolicy="no-referrer-when-downgrade"
        allowFullScreen
      />
      <div className="absolute bottom-2 right-2 flex items-center gap-1 rounded-md bg-white/90 px-1.5 py-1 text-xs shadow">
        <span className="px-1 font-semibold" title="Ángulo horizontal con el que se muestra la foto">Ángulo {Math.round(fov)}°</span>
        <button className="rounded border px-1.5 font-bold hover:bg-slate-100" title="Abrir (menos zoom)" onClick={() => step(1.25)}>−</button>
        <button className="rounded border px-1.5 font-bold hover:bg-slate-100" title="Cerrar (más zoom)" onClick={() => step(0.8)}>+</button>
        {manual != null && <button className="rounded border px-1.5 hover:bg-slate-100" title="Volver al ángulo de la cámara" onClick={() => setManual(null)}>↺</button>}
      </div>
    </div>
  );
}
