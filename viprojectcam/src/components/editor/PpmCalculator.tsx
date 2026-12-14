import { useMemo, useState } from 'react';
import { CATALOG, refOf } from '../../data/catalog';
import { DORI_PPM } from '../../lib/optics';
import { REF_SENSOR, catalogFits, genericRows, slantM, type PpmInput } from '../../lib/ppmTool';

const n1 = (v: number, d = 1) => v.toLocaleString('es-ES', { maximumFractionDigits: d });

/** Calculadora de píxeles por metro para analíticas de comportamiento (EPI, chaleco, gafas…). */
export default function PpmCalculator({ onClose }: { onClose: () => void }) {
  const [inp, setInp] = useState<PpmInput>({ ppm: 250, heightM: 4, distanceM: 10, targetHeightM: 1.6 });
  const [brand, setBrand] = useState('');
  const set = (patch: Partial<PpmInput>) => setInp((s) => ({ ...s, ...patch }));
  const ok = inp.ppm > 0 && inp.distanceM > 0 && inp.heightM > 0;
  const rows = useMemo(() => (ok ? genericRows(inp) : []), [inp, ok]);
  const brands = useMemo(() => [...new Set(CATALOG.map((p) => p.brand))].sort(), []);
  const fits = useMemo(() => (ok ? catalogFits(inp, brand ? CATALOG.filter((p) => p.brand === brand) : CATALOG) : []), [inp, ok, brand]);
  const num = (label: string, v: number | undefined, on: (x: number | undefined) => void, unit: string, step = 0.1) => (
    <label className="block text-[12px] text-slate-600">
      {label}
      <span className="mt-0.5 flex items-center gap-1">
        <input type="number" step={step} min={0} className="input" value={v ?? ''} onChange={(e) => on(e.target.value === '' ? undefined : Number(e.target.value))} />
        <span className="shrink-0 text-slate-500">{unit}</span>
      </span>
    </label>
  );
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/50 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl">
        <div className="flex items-start justify-between border-b border-vt-line px-5 py-3">
          <div>
            <div className="font-title text-[17px] font-semibold text-vt-ink">Calculadora de píxeles por metro</div>
            <div className="text-xs text-slate-500">Para analíticas de comportamiento (EPI, chaleco, gafas, casco…): pon los px/m que pide el fabricante y te digo la resolución, la óptica y las cámaras que llegan.</div>
          </div>
          <button className="ml-4 text-xl leading-none text-slate-400 hover:text-vt-ink" onClick={onClose} aria-label="Cerrar">×</button>
        </div>
        <div className="overflow-y-auto px-5 py-4 text-sm">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            {num('Píxeles por metro (fabricante)', inp.ppm, (x) => set({ ppm: x ?? 0 }), 'px/m', 1)}
            {num('Altura de la cámara', inp.heightM, (x) => set({ heightM: x ?? 0 }), 'm')}
            {num('Distancia al objetivo', inp.distanceM, (x) => set({ distanceM: x ?? 0 }), 'm')}
            {num('Altura del detalle', inp.targetHeightM, (x) => set({ targetHeightM: x ?? 0 }), 'm')}
            {num('Anchura mínima de escena', inp.minSceneM, (x) => set({ minSceneM: x || undefined }), 'm')}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-slate-500">Referencias EN 62676-4:</span>
            {(['D', 'O', 'R', 'I'] as const).map((k) => (
              <button key={k} className={inp.ppm === DORI_PPM[k] ? 'chip-on' : 'chip'} onClick={() => set({ ppm: DORI_PPM[k] })}>
                {`${{ D: 'Detección', O: 'Observación', R: 'Reconocimiento', I: 'Identificación' }[k]} ${n1(DORI_PPM[k])}`}
              </button>
            ))}
          </div>
          <p className="mt-2 text-xs text-slate-500">Altura del detalle: cabeza o gafas ≈ 1,7 m, pecho o chaleco ≈ 1,3 m. Cada analítica pide sus px/m (no es lo mismo unas gafas que un chaleco): usa el dato de su ficha.</p>

          {ok && (
            <>
              <div className="mt-4 rounded-lg bg-vt-soft px-3 py-2">
                {`Distancia real cámara–objetivo: ${n1(slantM(inp))} m (en diagonal por la diferencia de alturas).`}
              </div>
              <h3 className="mt-4 font-semibold text-vt-ink">Qué hace falta, por resolución</h3>
              <table className="mt-1 w-full text-left text-xs">
                <thead className="text-slate-500"><tr><th className="py-1">Resolución</th><th>Escena máx. a esa distancia</th><th>Ángulo máx.</th><th>{`Focal mín. (sensor ${REF_SENSOR})`}</th></tr></thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.mp} className={`border-t border-vt-line ${inp.minSceneM && r.maxSceneM < inp.minSceneM ? 'text-slate-400' : ''}`}>
                      <td className="py-1 font-semibold">{`${r.mp} MP (${r.w} px)`}</td>
                      <td>{`${n1(r.maxSceneM)} m`}</td>
                      <td>{`${n1(r.maxHfovDeg)}°`}</td>
                      <td>{`${n1(r.focalMm)} mm o más`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="mt-4 flex items-center justify-between gap-2">
                <h3 className="font-semibold text-vt-ink">{`Cámaras del catálogo que llegan (${fits.length})`}</h3>
                <select className="input w-48" value={brand} onChange={(e) => setBrand(e.target.value)}>
                  <option value="">Todas las marcas</option>
                  {brands.map((b) => <option key={b} value={b}>{b}</option>)}
                </select>
              </div>
              {fits.length ? (
                <table className="mt-1 w-full text-left text-xs">
                  <thead className="text-slate-500"><tr><th className="py-1">Modelo</th><th>Marca</th><th>Resolución</th><th>Focal a poner</th><th>px/m</th><th>Escena</th></tr></thead>
                  <tbody>
                    {fits.slice(0, 40).map((f) => (
                      <tr key={f.product.id} className="border-t border-vt-line">
                        <td className="py-1 font-semibold">{refOf(f.product)}</td>
                        <td>{f.product.brand}</td>
                        <td>{`${n1(f.product.resolution.mp)} MP · ${f.product.resolution.w} px`}</td>
                        <td>{f.product.lens.maxMm > f.product.lens.minMm ? `${n1(f.focalMm)} mm (${n1(f.product.lens.minMm)}–${n1(f.product.lens.maxMm)})` : `${n1(f.focalMm)} mm fija`}</td>
                        <td>{n1(f.ppm, 0)}</td>
                        <td>{`${n1(f.sceneM)} m`}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="mt-1 text-xs text-amber-800">Ninguna cámara del catálogo llega: acerca la cámara, baja la altura o usa más resolución.</p>
              )}
              {fits.length > 40 && <p className="mt-1 text-xs text-slate-500">Se muestran las 40 primeras (menos megapíxeles y más escena primero).</p>}
              <p className="mt-3 text-[11px] text-slate-500">Cálculo con la resolución horizontal y el ángulo de la ficha a la focal indicada. En varifocales, la focal más abierta que aún da los px/m. La analítica también necesita buena luz y nitidez: con poca luz conviene un margen.</p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
