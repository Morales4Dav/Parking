import { useEffect, useRef, useState } from 'react';
import { track } from '../../api';
import type { Floor, Project, ProjectType, Wall } from '../../types';
import { useStore } from '../../store/store';
import { productFor, refOf } from '../../data/catalog';
import { PROJECT_TYPES } from '../ProjectTypes';
import { fileToOverlay } from '../../lib/planUpload';
import { mapRef } from '../../lib/mapRef';
import { columnCenter, columnSide, distM, fmtM, imagePxToLatLng, makeColumn, toPos } from '../../lib/geo';
import type { GeoJSONSource } from 'maplibre-gl';
import { rulerLength } from '../../lib/scene';
import CameraPanel from './CameraPanel';
import { layoutImported, readCamerasXlsx } from '../../lib/excel';
import { defaultCamera } from './placement';
import { ANALYTICS, analyticsById, analyticsLabel } from '../../data/analytics';
import { resolveAnalytics, supportsAnalytics } from '../../lib/analytics';
import { Section, Slider } from './ui';
import { LinkPanel, NetworkSummary, NodePanel, ShapePanel } from './NetworkPanels';
import { SHAPE_KINDS } from '../../lib/shapes';

export default function RightPanel({ project, floor, readOnly }: { project: Project; floor: Floor; readOnly: boolean }) {
  const sel = useStore((s) => s.selection);
  if (sel?.kind === 'camera') {
    const cam = floor.devices.find((d) => d.id === sel.id);
    if (cam) return <CameraPanel key={cam.id} cam={cam} floor={floor} readOnly={readOnly} />;
  }
  if (sel?.kind === 'wall') {
    const w = floor.walls.find((x) => x.id === sel.id);
    if (w) return <WallPanel wall={w} readOnly={readOnly} />;
  }
  if (sel?.kind === 'markup') {
    const m = floor.markups.find((x) => x.id === sel.id);
    if (m && SHAPE_KINDS.includes(m.kind)) return <ShapePanel key={m.id} m={m} readOnly={readOnly} />;
    if (m) {
      return (
        <Section title={m.kind === 'regla' ? 'Medida' : 'Anotación'}>
          {m.kind === 'regla' ? <div className="text-3xl font-bold">{fmtM(rulerLength(m.points), 2)}</div> : <div>{m.text}</div>}
          {!readOnly && <button className="btn-ghost mt-4 text-red-600" onClick={() => useStore.getState().removeMarkup(m.id)}>Eliminar</button>}
        </Section>
      );
    }
  }
  if (sel?.kind === 'node') {
    const n = floor.nodes?.find((x) => x.id === sel.id);
    if (n) return <NodePanel key={n.id} node={n} project={project} floor={floor} readOnly={readOnly} />;
  }
  if (sel?.kind === 'link') {
    const l = floor.links?.find((x) => x.id === sel.id);
    if (l) return <LinkPanel key={l.id} link={l} project={project} floor={floor} readOnly={readOnly} />;
  }
  if (sel?.kind === 'overlay') {
    const o = floor.overlays.find((x) => x.id === sel.id);
    if (o) return <OverlayPanel overlayId={o.id} floor={floor} project={project} readOnly={readOnly} />;
  }
  return <ProjectPanel project={project} floor={floor} readOnly={readOnly} />;
}

function WallPanel({ wall, readOnly }: { wall: Wall; readOnly: boolean }) {
  const { updateWall, removeWall } = useStore.getState();
  if (wall.kind === 'columna') {
    const side = columnSide(wall);
    return (
      <Section title="Columna">
        <Slider label="Lado" unit="m" min={0.1} max={3} step={0.05} value={Math.round(side * 100) / 100} disabled={readOnly} onChange={(v) => updateWall(wall.id, makeColumn(columnCenter(wall), v))} />
        <div className="mt-2">
          <Slider label="Altura" unit="m" min={0.5} max={30} step={0.1} value={wall.heightM} disabled={readOnly} onChange={(v) => updateWall(wall.id, { heightM: v })} />
        </div>
        <ul className="mt-3 space-y-1 rounded-lg bg-slate-50 p-2.5 text-xs text-slate-600">
          <li><b>Mover:</b> arrastra la etiqueta ✥ que sale a su lado.</li>
          <li><b>Más columnas:</b> herramienta Columna de la barra, un clic en cada una (salen del mismo tamaño y altura).</li>
          <li>Tapa la visión desde cualquier lado: hace sombra rayada en los haces y bloquea al muñeco si queda detrás.</li>
        </ul>
        {!readOnly && <button className="btn-ghost mt-4 text-red-600" onClick={() => removeWall(wall.id)}>Eliminar columna</button>}
      </Section>
    );
  }
  return (
    <Section title="Muro / obstáculo">
      <div className="mb-3 flex gap-1.5">
        {(['muro', 'valla'] as const).map((k) => (
          <button key={k} disabled={readOnly} className={wall.kind === k ? 'chip-on' : 'chip'} onClick={() => updateWall(wall.id, { kind: k })}>
            {k[0].toUpperCase() + k.slice(1)}
          </button>
        ))}
      </div>
      <Slider label="Altura" unit="m" min={0.5} max={15} step={0.1} value={wall.heightM} disabled={readOnly} onChange={(v) => updateWall(wall.id, { heightM: v })} />
      <div className="mt-2 text-sm text-slate-600">Longitud: <b>{fmtM(distM(wall.a, wall.b), 2)}</b></div>
      <ul className="mt-3 space-y-1 rounded-lg bg-slate-50 p-2.5 text-xs text-slate-600">
        <li><b>Mover el muro entero:</b> arrastra la etiqueta ✥ del centro. Se separa de los muros a los que estaba unido.</li>
        <li><b>Mover una esquina:</b> arrastra el cuadrado del extremo. Si está unida a otro muro, se mueven los dos; al soltarla cerca de otro extremo, se engancha.</li>
        <li><b>Separar una esquina unida:</b> doble clic sobre su cuadrado.</li>
      </ul>
      <p className="mt-2 text-xs text-slate-500">La sombra es 2D: el muro bloquea la visión por detrás en el plano. La altura se usará en la vista 3D (fase 2).</p>
      {!readOnly && <button className="btn-ghost mt-4 text-red-600" onClick={() => removeWall(wall.id)}>Eliminar muro</button>}
    </Section>
  );
}

/** Recortar un plano (se queda con un rectángulo de la imagen) y elegir cuál queda encima. */
function CropSection({ overlayId, floor, readOnly }: { overlayId: string; floor: Floor; readOnly: boolean }) {
  const o = floor.overlays.find((x) => x.id === overlayId)!;
  const [c, setC] = useState({ l: 0, r: 0, t: 0, b: 0 });
  const [busy, setBusy] = useState(false);
  const idx = floor.overlays.findIndex((x) => x.id === o.id);
  const px = { x0: (c.l / 100) * o.imageW, x1: o.imageW * (1 - c.r / 100), y0: (c.t / 100) * o.imageH, y1: o.imageH * (1 - c.b / 100) };
  const active = c.l + c.r + c.t + c.b > 0;
  // Recuadro de lo que se queda, dibujado en el mapa
  useEffect(() => {
    const src = mapRef.current?.getSource('draft') as GeoJSONSource | undefined;
    if (!src) return;
    if (!active) { src.setData({ type: 'FeatureCollection', features: [] }); return; }
    const ring = ([[px.x0, px.y0], [px.x1, px.y0], [px.x1, px.y1], [px.x0, px.y1], [px.x0, px.y0]] as [number, number][]).map((q) => toPos(imagePxToLatLng(o, q)));
    src.setData({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: ring } });
    return () => { src.setData({ type: 'FeatureCollection', features: [] }); };
  }, [c, o.anchor, o.rotationDeg, o.metersPerPixel]); // eslint-disable-line react-hooks/exhaustive-deps

  const apply = async () => {
    setBusy(true);
    try {
      const img = new Image();
      img.src = o.imageUrl;
      await img.decode();
      const sx = img.naturalWidth / o.imageW;
      const w = Math.max(1, Math.round(px.x1 - px.x0));
      const h = Math.max(1, Math.round(px.y1 - px.y0));
      const cv = document.createElement('canvas');
      cv.width = Math.round(w * sx);
      cv.height = Math.round(h * sx);
      cv.getContext('2d')!.drawImage(img, px.x0 * sx, px.y0 * sx, w * sx, h * sx, 0, 0, cv.width, cv.height);
      const png = /\.png$/i.test(o.fileName);
      const cal = o.calibration
        ? { ...o.calibration, p1: [o.calibration.p1[0] - px.x0, o.calibration.p1[1] - px.y0] as [number, number], p2: [o.calibration.p2[0] - px.x0, o.calibration.p2[1] - px.y0] as [number, number] }
        : undefined;
      useStore.getState().updateOverlay(o.id, {
        imageUrl: cv.toDataURL(png ? 'image/png' : 'image/jpeg', 0.92),
        anchor: imagePxToLatLng(o, [px.x0, px.y0]),
        imageW: w,
        imageH: h,
        calibration: cal,
      });
      setC({ l: 0, r: 0, t: 0, b: 0 });
      useStore.getState().showToast('Plano recortado');
    } catch {
      useStore.getState().showToast('No se pudo recortar el plano');
    } finally {
      setBusy(false);
    }
  };
  const move = (dir: -1 | 1) => {
    const list = [...floor.overlays];
    const j = idx + dir;
    if (j < 0 || j >= list.length) return;
    [list[idx], list[j]] = [list[j], list[idx]];
    useStore.getState().updateFloor(() => ({ overlays: list }));
  };
  return (
    <Section title="Recortar y superponer">
      <p className="mb-2 text-xs text-slate-500">Quita lo que no necesitas del plano: el recuadro azul del mapa es lo que se queda. Se mantiene la escala y la calibración.</p>
      <div className="grid grid-cols-2 gap-x-4">
        {([['l', 'Izquierda'], ['r', 'Derecha'], ['t', 'Arriba'], ['b', 'Abajo']] as const).map(([k, l]) => (
          <Slider key={k} label={`Quitar ${l.toLowerCase()}`} unit="%" min={0} max={90} step={1} value={c[k]} disabled={readOnly || busy}
            onChange={(v) => setC((x) => ({ ...x, [k]: Math.min(v, 95 - (k === 'l' ? x.r : k === 'r' ? x.l : k === 't' ? x.b : x.t)) }))} />
        ))}
      </div>
      <div className="mt-2 flex gap-2">
        <button className="btn-primary" disabled={readOnly || busy || !active} onClick={apply}>{busy ? 'Recortando…' : 'Aplicar recorte'}</button>
        {active && <button className="btn-ghost" onClick={() => setC({ l: 0, r: 0, t: 0, b: 0 })}>Cancelar</button>}
      </div>
      <p className="mt-1 text-[11px] text-slate-400">El recorte no se puede deshacer: si te equivocas, vuelve a subir el plano.</p>
      {floor.overlays.length > 1 && (
        <div className="mt-3 flex items-center gap-2 border-t pt-3 text-sm">
          <span className="text-slate-600">Orden: {idx === floor.overlays.length - 1 ? 'encima de todos' : idx === 0 ? 'debajo de todos' : `${floor.overlays.length - idx}º desde arriba`}</span>
          <button className="btn-ghost ml-auto !px-2 !py-1 text-xs" disabled={readOnly || idx === floor.overlays.length - 1} onClick={() => move(1)}>Traer delante</button>
          <button className="btn-ghost !px-2 !py-1 text-xs" disabled={readOnly || idx === 0} onClick={() => move(-1)}>Enviar detrás</button>
        </div>
      )}
    </Section>
  );
}

function OverlayPanel({ overlayId, floor, project, readOnly }: { overlayId: string; floor: Floor; project: Project; readOnly: boolean }) {
  const o = floor.overlays.find((x) => x.id === overlayId)!;
  const { updateOverlay, removeOverlay, setTool, select } = useStore.getState();
  const tool = useStore((s) => s.tool);
  const ro = readOnly || o.locked;
  return (
    <div>
      <Section title="Plano" right={<button className="text-xs text-vt-red" onClick={() => select(null)}>Cerrar</button>}>
        <div className="text-sm font-semibold">{o.fileName}</div>
        <div className="text-xs text-slate-500">{o.imageW} × {o.imageH} px · {o.calibration ? `calibrado con cota de ${o.calibration.realMeters} m` : 'pendiente de calibrar'}</div>
        <div className="mt-1 text-xs text-slate-500">Escala: {(o.metersPerPixel * 1000).toFixed(1)} mm/px · ancho {fmtM(o.imageW * o.metersPerPixel)}</div>
      </Section>
      <Section title="1 · Situar el plano">
        <p className="mb-2 text-xs text-slate-500">Arrastra el marcador «Mover plano» y gira para ajustarlo sobre el satélite.</p>
        <Slider label="Rotación" unit="°" min={-180} max={180} step={0.5} value={o.rotationDeg} disabled={ro} onChange={(v) => updateOverlay(o.id, { rotationDeg: v })} />
        <Slider label="Opacidad" unit="%" min={10} max={100} step={5} value={Math.round(o.opacity * 100)} disabled={readOnly} onChange={(v) => updateOverlay(o.id, { opacity: v / 100 })} />
        <label className="mt-2 flex items-center gap-2 text-sm">
          <input type="checkbox" checked={o.locked} disabled={readOnly} onChange={() => updateOverlay(o.id, { locked: !o.locked })} /> Bloquear plano
        </label>
      </Section>
      <CropSection overlayId={o.id} floor={floor} readOnly={ro} />
      <Section title="2 · Cota real">
        <p className="mb-2 text-xs text-slate-500">Marca dos puntos sobre una cota conocida del plano y escribe la medida real.</p>
        <button className="btn-primary" disabled={ro || tool === 'calibrar'} onClick={() => setTool('calibrar')}>
          {tool === 'calibrar' ? 'Marcando puntos en el plano…' : o.calibration ? 'Recalibrar' : 'Calibrar con cota'}
        </button>
        {project.base === 'plano' && !o.calibration && (
          <div className="mt-3 rounded-lg bg-slate-50 p-2 text-xs text-slate-600">Sin mapa (plano suelto): la cota real es obligatoria antes de colocar cámaras.</div>
        )}
      </Section>
      <Section title="3 · Muros y alturas">
        <p className="text-xs text-slate-500">Repasa los muros del plano con la herramienta <b>Muro</b> para calcular sombras. Detección automática en fase 2.</p>
        <button className="btn-ghost mt-2" disabled={readOnly} onClick={() => setTool('muro')}>Dibujar muros</button>
      </Section>
      {!readOnly && (
        <div className="p-5">
          <button className="btn-ghost text-red-600" onClick={() => confirm('¿Quitar este plano?') && removeOverlay(o.id)}>Quitar plano</button>
        </div>
      )}
    </div>
  );
}

function ProjectPanel({ project, floor, readOnly }: { project: Project; floor: Floor; readOnly: boolean }) {
  const { updateProject, addOverlay, select, showToast } = useStore.getState();
  const xlsRef = useRef<HTMLInputElement>(null);
  const [missing, setMissing] = useState<string[]>([]);
  const importCams = async (f: File) => {
    track('excel_importado', project.id);
    const m = mapRef.current;
    if (!m) return;
    try {
      const rows = await readCamerasXlsx(f);
      const c = m.getCenter();
      const cams = layoutImported(rows, { lat: c.lat, lng: c.lng }, (id, pos) => defaultCamera(id, pos, project, floor));
      const s = useStore.getState();
      cams.forEach((cam) => s.addCamera(cam));
      const notFound = rows.filter((r) => !r.product).map((r) => r.ref);
      setMissing(notFound);
      showToast(`${cams.length} cámaras colocadas en el centro del mapa${notFound.length ? ` · ${notFound.length} referencias no encontradas` : ''}. Arrástralas a su sitio.`);
    } catch (e) {
      showToast(`No se ha podido leer el Excel: ${(e as Error).message}`);
    }
  };
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const upload = async (f: File) => {
    const m = mapRef.current;
    if (!m) return;
    setBusy(true);
    try {
      const c = m.getCenter();
      const { pages, ...ov } = await fileToOverlay(f, { lat: c.lat, lng: c.lng });
      const id = addOverlay(ov);
      select({ kind: 'overlay', id });
      if (pages > 1) showToast(`PDF de ${pages} páginas: se usa la primera (multiplanta en fase 2)`);
    } catch (e) {
      showToast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <Section title="Proyecto">
        <label className="label">Cliente</label>
        <input className="input mb-3" value={project.client ?? ''} disabled={readOnly} onChange={(e) => updateProject(project.id, { client: e.target.value })} />
        <label className="label">Tipo (solo filtra catálogo y herramientas)</label>
        <select className="input" value={project.type === 'cctv' ? 'generico' : project.type} disabled={readOnly} onChange={(e) => updateProject(project.id, { type: e.target.value as ProjectType })}>
          {PROJECT_TYPES.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
        </select>
        {project.base === 'mapa' && (
          <label className="mt-3 flex items-start gap-2 text-sm" title="Modelo de elevaciones EU-DEM (~25 m): corrige zona ciega y alcance en pendientes y marca lo que tapa una loma">
            <input type="checkbox" className="mt-1" disabled={readOnly} checked={project.terrain !== false} onChange={(e) => updateProject(project.id, { terrain: e.target.checked ? undefined : false })} />
            <span>Relieve del terreno<span className="block text-[11px] text-slate-500">{project.baseLayer === 'plano' || project.baseLayer === 'blanco' ? 'Solo se aplica con fondo «Mapa» o «Satélite»: con «Plano» o «En blanco», suelo llano.' : 'Altitud, pendientes y lomas que tapan la visión. Sin él, suelo llano.'}</span></span>
          </label>
        )}
      </Section>

      <Section
        title={`Cámaras (${floor.devices.length})`}
        right={!readOnly ? (
          <>
            <button className="text-xs font-semibold text-vt-red" onClick={() => xlsRef.current?.click()} title="Excel con columnas Producto | Cantidad">Importar Excel</button>
            <input ref={xlsRef} type="file" hidden accept=".xlsx,.xls,.csv" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) importCams(f); }} />
          </>
        ) : undefined}
      >
        {missing.length > 0 && (
          <div className="mb-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-900">
            No encontradas en el catálogo: <b>{missing.join(', ')}</b>
            <button className="ml-2 font-semibold underline" onClick={() => setMissing([])}>Cerrar</button>
          </div>
        )}
        {floor.devices.length === 0 && <p className="text-sm text-slate-500">Arrastra una cámara del catálogo al mapa o importa un Excel (Producto | Cantidad).</p>}
        <ul className="space-y-1">
          {floor.devices.map((d) => {
            const p = productFor(d);
            return (
              <li key={d.id}>
                <button className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-slate-50" onClick={() => {
                  select({ kind: 'camera', id: d.id });
                  mapRef.current?.easeTo({ center: [d.position.lng, d.position.lat] });
                }}>
                  <span className="rounded bg-vt-ink px-1.5 text-xs font-bold text-white">{d.label}</span>
                  <span className="truncate">{p ? refOf(p) : d.productId}<span className="ml-1 text-xs text-slate-500">{p?.brand}</span></span>
                  {d.parentId && <span className="ml-auto shrink-0 rounded bg-emerald-100 px-1 text-[10px] font-semibold text-emerald-800" title="Cierra el ángulo ciego de la térmica principal">ángulo ciego</span>}
                  {!!p?.channels?.length && <span className="ml-auto shrink-0 rounded bg-teal-100 px-1 text-[10px] font-semibold text-teal-800">{p.channels.length + 1} CH</span>}
                </button>
              </li>
            );
          })}
        </ul>
      </Section>

      <Section title="Planos">
        <ul className="mb-2 space-y-1">
          {floor.overlays.map((o) => (
            <li key={o.id}>
              <button className="flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-sm hover:border-vt-red" onClick={() => select({ kind: 'overlay', id: o.id })}>
                <span className="truncate">{o.fileName}</span>
                <span className={`rounded px-1.5 text-[10px] font-bold ${o.calibration ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>{o.calibration ? 'OK' : 'ESCALA'}</span>
              </button>
            </li>
          ))}
        </ul>
        {!readOnly && (
          <>
            <button className="w-full rounded-xl border-2 border-dashed p-4 text-center text-sm hover:border-vt-red" disabled={busy} onClick={() => fileRef.current?.click()}>
              <b>{busy ? 'Procesando…' : 'Añadir plano'}</b>
              <div className="text-xs text-slate-500">PDF, PNG o JPG (DWG/DXF en fase 2)</div>
            </button>
            <input ref={fileRef} type="file" hidden accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/*" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) upload(f); }} />
          </>
        )}
      </Section>

      <AnalyticsProjectSection project={project} floor={floor} readOnly={readOnly} />

      <NetworkSummary project={project} floor={floor} />

      <Section title="Muros y obstáculos">
        <p className="text-sm text-slate-600">{floor.walls.filter((w) => w.kind !== 'columna').length} muros · {floor.walls.filter((w) => w.kind === 'columna').length} columnas · {floor.markups.filter((m) => m.kind === 'regla').length} medidas</p>
      </Section>
    </div>
  );
}

function AnalyticsProjectSection({ project, floor, readOnly }: { project: Project; floor: Floor; readOnly: boolean }) {
  const { updateProject } = useStore.getState();
  const [pick, setPick] = useState('');
  const thermals = floor.devices.filter((d) => {
    const p = productFor(d);
    return !d.parentId && p ? supportsAnalytics(p) : false;
  });
  const withAn = thermals.filter((d) => !!resolveAnalytics(d, productFor(d)!, project).id).length;
  const legacy = project.analytics?.thermalId;
  // Deja la elección escrita en cada térmica (nada se hereda en silencio) y quita la analítica «del proyecto»
  const apply = (id: string) =>
    updateProject(project.id, (p) => ({
      analytics: { ...(p.analytics ?? {}), thermalId: undefined },
      floors: p.floors.map((f) => ({
        ...f,
        devices: f.devices.map((d) => {
          const pr = productFor(d);
          return !d.parentId && pr && supportsAnalytics(pr) ? { ...d, analytics: { choice: id || 'ninguna' } } : d;
        }),
      })),
    }));
  return (
    <Section title="Analítica">
      <div className="text-sm">{`Llevan analítica: ${withAn} de ${thermals.length} térmicas`}</div>
      <p className="mt-1 text-xs text-slate-500">Cada térmica lleva la que elijas en su panel (pestaña Analítica). Solo esas salen en el listado de material.</p>
      {legacy && (
        <p className="mt-2 rounded bg-amber-50 px-2 py-1 text-xs text-amber-800">
          {`Este proyecto ponía ${legacy === 'camara' ? 'la analítica de la cámara' : analyticsLabel(analyticsById(legacy)!) } a todas las térmicas sin una elegida. Pulsa «Quitar de las que no la tienen elegida» o aplica una a todas.`}
          {!readOnly && (
            <button className="btn-ghost mt-1 block" onClick={() => updateProject(project.id, (p) => ({ analytics: { ...(p.analytics ?? {}), thermalId: undefined } }))}>Quitar de las que no la tienen elegida</button>
          )}
        </p>
      )}
      <div className="mt-3">
        <span className="label">Poner la misma a todas las térmicas</span>
        <div className="flex gap-2">
          <select className="input" disabled={readOnly} value={pick} onChange={(e) => setPick(e.target.value)}>
            <option value="">Sin analítica</option>
            <option value="camara">Analítica de la propia cámara (ficha)</option>
            {ANALYTICS.filter((a) => a.kind === 'termica').map((a) => <option key={a.id} value={a.id}>{analyticsLabel(a)}</option>)}
          </select>
          <button className="btn-ghost shrink-0" disabled={readOnly || !thermals.length} onClick={() => apply(pick)}>Aplicar a todas</button>
        </div>
      </div>
      <p className="mt-2 text-xs text-slate-500">Después se puede cambiar en cada una. La distancia se adapta a la lente y al tamaño de píxel de cada térmica.</p>
    </Section>
  );
}
