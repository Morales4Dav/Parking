import type { CameraProduct, Floor, PlacedCamera } from '../../types';
import { productFor } from '../../data/catalog';
import { solarUrl } from '../../data/solar';
import { MIN_AUTONOMY_DAYS, POWER_FACTORS, cameraPower, solarSizing, type CameraPower } from '../../lib/power';
import { NumField, Section } from './ui';

const n1 = (n: number) => n.toLocaleString('es-ES', { maximumFractionDigits: 1 });
const n0 = (n: number) => Math.round(n).toLocaleString('es-ES');

const SRC: Record<CameraPower['src'], { label: string; cls: string; title: string }> = {
  ficha: { label: 'Ficha', cls: 'bg-emerald-50 text-emerald-700', title: 'Consumo de la ficha web' },
  estimado: { label: 'Estimado', cls: 'bg-amber-50 text-amber-700', title: 'Consumo máximo de la ficha con los factores de día y noche' },
  va: { label: 'V × A', cls: 'bg-amber-50 text-amber-700', title: 'Calculado con la tensión y la corriente de la ficha, con los factores de día y noche' },
  usuario: { label: 'Escrito a mano', cls: 'bg-sky-50 text-sky-700', title: 'Consumo escrito por el usuario' },
  sin: { label: 'Sin dato', cls: 'bg-red-50 text-red-700', title: 'La ficha no da el consumo' },
};

/** Barra + campo para un consumo medio en W. */
function WattBar({ label, value, max, disabled, onChange }: { label: string; value: number; max: number; disabled?: boolean; onChange: (v: number) => void }) {
  return (
    <div>
      <div className="flex items-center justify-between gap-2 text-sm">
        <span className="text-slate-600">{label}</span>
        <span className="flex items-center gap-1">
          <NumField value={value || undefined} placeholder="—" min={0} max={200} disabled={disabled} decimals={1} onChange={(v) => v != null && onChange(v)} />
          <span className="text-slate-500">W</span>
        </span>
      </div>
      <input type="range" className="w-full accent-[#ca181a]" min={0} max={max} step={0.1} value={value} disabled={disabled} onChange={(e) => onChange(parseFloat(e.target.value))} aria-label={label} />
    </div>
  );
}

export default function PowerSection({ cam, product, floor, readOnly, onChange }: { cam: PlacedCamera; product: CameraProduct; floor: Floor; readOnly: boolean; onChange: (p: PlacedCamera['power']) => void }) {
  const mode = cam.power?.mode ?? 'poe';
  const pw = cameraPower(product, cam);
  const fromSheet = cameraPower(product);
  // Las cámaras que van en su mismo poste (la del ángulo ciego) cuelgan del mismo kit
  const kids = floor.devices.filter((d) => d.parentId === cam.id);
  const loads = [{ power: pw, product }, ...kids.flatMap((k) => { const kp = productFor(k); return kp ? [{ power: cameraPower(kp, k), product: kp }] : []; })];
  const sz = mode === 'solar' ? solarSizing(cam.position, loads, cam.power?.kitId) : null;
  const set = (patch: Partial<NonNullable<PlacedCamera['power']>>) => onChange({ mode, ...cam.power, ...patch });
  const barMax = Math.max(20, Math.ceil((pw.maxW ?? Math.max(pw.nightW, 10)) * 1.5));
  const src = SRC[pw.src];
  const pick = sz?.chosen;

  return (
    <Section title="Alimentación">
      <div className="grid grid-cols-2 gap-1.5">
        {(['poe', 'solar'] as const).map((m) => (
          <button key={m} disabled={readOnly} onClick={() => set({ mode: m })} className={`rounded-lg border px-2 py-2 text-left text-sm ${mode === m ? 'border-vt-red bg-vt-soft font-semibold text-vt-red' : 'border-slate-200 hover:bg-slate-50'}`}>
            {m === 'poe' ? 'PoE' : 'Panel solar + batería'}
            <div className="text-[11px] font-normal text-slate-500">{m === 'poe' ? 'Desde un switch PoE' : 'Sin cable de corriente'}</div>
          </button>
        ))}
      </div>

      {mode === 'poe' && (
        <p className="mt-3 text-xs text-slate-500">
          Se conecta a un switch PoE.{product.power?.maxW ? ` Consumo máximo de ficha: ${n1(product.power.maxW)} W.` : ''}
        </p>
      )}

      {mode === 'solar' && sz && (
        <>
          <div className="mt-4 flex items-center justify-between">
            <span className="label !mb-0">Consumo medio de la cámara</span>
            <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${src.cls}`} title={src.title}>{src.label}</span>
          </div>
          {pw.src === 'sin' && <p className="mt-1 rounded bg-amber-50 px-2 py-1.5 text-xs text-amber-800">La ficha no da el consumo de esta cámara: escribe su consumo medio de día y de noche.</p>}
          <div className="mt-2 space-y-2">
            <WattBar label="De día" value={pw.dayW} max={barMax} disabled={readOnly} onChange={(v) => set({ dayW: v, nightW: cam.power?.nightW ?? pw.nightW })} />
            <WattBar label="De noche (con IR)" value={pw.nightW} max={barMax} disabled={readOnly} onChange={(v) => set({ nightW: v, dayW: cam.power?.dayW ?? pw.dayW })} />
          </div>
          <p className="mt-1 text-[11px] leading-snug text-slate-500">
            {pw.src === 'usuario' ? (
              <>Consumo escrito a mano. {fromSheet.src !== 'sin' && <button className="text-vt-red hover:underline" disabled={readOnly} onClick={() => set({ dayW: undefined, nightW: undefined })}>Volver al de la ficha</button>}</>
            ) : pw.src === 'ficha' ? (
              <>De la ficha: {pw.text}</>
            ) : pw.src !== 'sin' ? (
              <>{`La ficha da el consumo máximo (${n1(pw.maxW ?? 0)} W): el medio sale de aplicarle ${Math.round(POWER_FACTORS[pw.kind].day * 100)} % de día y ${Math.round(POWER_FACTORS[pw.kind].night * 100)} % de noche.`} <b className="font-semibold">{POWER_FACTORS[pw.kind].label}</b></>
            ) : null}
          </p>
          {kids.length > 0 && <p className="mt-1 text-[11px] text-slate-500">{`Incluye las cámaras de su mismo poste (${kids.length + 1}): total ${n1(sz.dayW)} W de día y ${n1(sz.nightW)} W de noche.`}</p>}

          {sz.dailyWh > 0 && (
            <>
              <div className="mt-4">
                <span className="label">{pick && pick === sz.recommended ? 'Producto recomendado' : 'Producto'}</span>
                <select className="input" disabled={readOnly} value={pick?.kit.id ?? ''} onChange={(e) => set({ kitId: e.target.value === sz.recommended?.kit.id ? undefined : e.target.value })}>
                  {!sz.recommended && <option value="">{`— Ningún kit llega a ${MIN_AUTONOMY_DAYS} días —`}</option>}
                  {sz.kits.map((k) => (
                    <option key={k.kit.id} value={k.kit.id}>
                      {k === sz.recommended ? '★ ' : ''}{k.kit.id} · {k.kit.panelW} W · {n0(k.kit.batteryWh)} Wh · {n1(k.autonomyDays)} días{k.reason && k !== sz.recommended ? ` · ${k.reason}` : ''}
                    </option>
                  ))}
                </select>
                {pick && <a className="mt-1 inline-block text-xs text-vt-red hover:underline" href={solarUrl(pick.kit.id)} target="_blank" rel="noreferrer">Ver ficha en la web ↗</a>}
              </div>

              {pick && (
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <Tile label="Potencia de panel solar" value={`${pick.kit.panelW} W`} sub={`${n0(pick.panelWh)} Wh/día en invierno`} ok={pick.panelOk} />
                  <Tile label="Capacidad de la batería" value={`${n0(pick.kit.batteryWh)} Wh`} sub={`${n0(pick.kit.usableWh)} Wh útiles`} />
                  <Tile label="Consumo medio de la cámara" value={`${n1(sz.dayW)} / ${n1(sz.nightW)} W`} sub={`día / noche · ${n0(sz.dailyWh)} Wh/día`} />
                  <Tile label="Días de autonomía sin sol*" value={`${n1(pick.autonomyDays)} días`} sub={`mínimo ${MIN_AUTONOMY_DAYS}`} ok={pick.autonomyDays >= MIN_AUTONOMY_DAYS} big />
                </div>
              )}
              <p className="mt-2 text-[11px] leading-snug text-slate-500">* Los días de autonomía sin sol se calculan considerando desde que la batería está al 100 % de su capacidad.</p>
              <p className="mt-1 text-[11px] leading-snug text-slate-400">
                {`Peor día del año a esta latitud: ${n1(sz.dayH)} h de luz y ${n1(sz.nightH)} h de noche; ${n1(sz.sunH)} h de sol pico.`}{' '}
                {'Incluye un 10 % de pérdidas; no incluye calefactor.'}
                {sz.needsPoeInjector && <> {'Incluye el inyector PoE.'}</>}
                {pick?.kit.selfW ? <> {`Incluye el consumo del controlador (${n1(pick.kit.selfW)} W).`}</> : null}
              </p>
              {pick && !pick.ok && pick.reason && <p className="mt-2 rounded bg-amber-50 px-2 py-1.5 text-xs text-amber-800">{pick.reason}.</p>}
              {sz.needsPoeInjector && <p className="mt-2 rounded bg-amber-50 px-2 py-1.5 text-xs text-amber-800">Esta cámara solo se alimenta por PoE y los kits dan 12 V: hace falta un inyector PoE de 12 V.</p>}
              {sz.needs24V && <p className="mt-2 rounded bg-amber-50 px-2 py-1.5 text-xs text-amber-800">Esta cámara va a 24 V: solo valen los kits con salida de 24 V.</p>}
            </>
          )}
        </>
      )}
    </Section>
  );
}

function Tile({ label, value, sub, ok, big }: { label: string; value: string; sub?: string; ok?: boolean; big?: boolean }) {
  const tone = ok === undefined ? 'bg-[#f6f6f6]' : ok ? 'bg-emerald-50' : 'bg-red-50';
  return (
    <div className={`rounded-lg px-3 py-2.5 ${tone}`}>
      <div className="text-[11px] leading-tight text-slate-500">{label}</div>
      <div className={`font-title font-semibold text-vt-ink ${big ? 'text-[22px]' : 'text-[17px]'}`}>{value}</div>
      {sub && <div className="text-[11px] text-slate-500">{sub}</div>}
    </div>
  );
}
