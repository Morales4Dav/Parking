import { useRef, useState } from 'react';
import { api, SERVER_MODE } from '../api';
import { useStore } from '../store/store';
import { customNetProducts, saveLocalNetProducts, setCustomNetProducts, type NetProduct } from '../data/network';
import { downloadNetTemplate, parseNetProducts, type NetImportResult } from '../lib/netImport';

const KIND: Record<NetProduct['kind'], string> = { rack: 'Racks', caja: 'Cajas', switch: 'Switches', radio: 'Radios', antena: 'Antenas', utp: 'Cables UTP', fibra: 'Fibras' };

/**
 * Importador de productos de comunicaciones desde Excel: se descarga el Excel actual (sirve de plantilla),
 * se edita y se vuelve a subir. Sustituye a los importados antes; los de serie se mantienen.
 */
export default function NetProductsManager() {
  const fileRef = useRef<HTMLInputElement>(null);
  const [res, setRes] = useState<NetImportResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [, bump] = useState(0);
  const toast = useStore.getState().showToast;
  const current = customNetProducts();

  const read = async (f: File) => {
    try {
      setRes(parseNetProducts(await f.arrayBuffer()));
    } catch {
      setRes({ products: [], errors: ['No se ha podido leer el fichero (¿es un .xlsx?)'] });
    }
  };
  const save = async (list: NetProduct[]) => {
    setBusy(true);
    try {
      if (SERVER_MODE) {
        await api('PUT', '/api/netproducts', { products: list });
        setCustomNetProducts(list);
      } else saveLocalNetProducts(list);
      toast(list.length ? `${list.length} productos de red importados` : 'Productos importados eliminados');
      setRes(null);
      bump((n) => n + 1);
      // que los paneles abiertos vuelvan a leer la lista
      useStore.setState((s) => ({ layers: { ...s.layers } }));
    } catch (e) {
      toast(`No se ha podido guardar: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };
  const count = (list: NetProduct[]) =>
    (Object.keys(KIND) as NetProduct['kind'][]).map((k) => [k, list.filter((p) => p.kind === k).length] as const).filter(([, n]) => n);

  return (
    <div className="space-y-3 text-sm">
      <p className="text-slate-600">
        Racks, cajas, switches, radioenlaces, antenas y cables que salen en los selectores de la red. Descarga el Excel (lleva los productos actuales y una hoja de ayuda), añade o corrige filas y súbelo. {SERVER_MODE ? 'Se guarda en el servidor para todos los usuarios.' : 'Se guarda en este navegador.'}
      </p>
      <div className="flex flex-wrap gap-2">
        <button className="btn-ghost" onClick={downloadNetTemplate}>Descargar Excel</button>
        <button className="btn-primary" disabled={busy} onClick={() => fileRef.current?.click()}>Subir Excel…</button>
        {current.length > 0 && <button className="btn-ghost text-red-600" disabled={busy} onClick={() => confirm('¿Quitar todos los productos importados? Quedan solo los de serie.') && save([])}>Quitar importados</button>}
        <input ref={fileRef} type="file" hidden accept=".xlsx,.xls,.csv" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void read(f); }} />
      </div>
      <div className="text-xs text-slate-500">
        Importados ahora: <b>{current.length}</b>{current.length ? ` (${count(current).map(([k, n]) => `${KIND[k]} ${n}`).join(' · ')})` : ''}
      </div>
      {res && (
        <div className="rounded-lg border p-3">
          <div className="font-semibold">{res.products.length === 1 ? '1 producto leído' : `${res.products.length} productos leídos`}</div>
          {res.products.length > 0 && <div className="text-xs text-slate-600">{count(res.products).map(([k, n]) => `${KIND[k]} ${n}`).join(' · ')}</div>}
          {res.errors.length > 0 && (
            <ul className="mt-2 max-h-40 space-y-1 overflow-auto">
              {res.errors.map((e, i) => <li key={i} className="rounded bg-amber-50 p-1.5 text-xs text-amber-800">{e}</li>)}
            </ul>
          )}
          <div className="mt-3 flex gap-2">
            <button className="btn-primary" disabled={busy || !res.products.length} onClick={() => save(res.products)}>Guardar estos productos</button>
            <button className="btn-ghost" onClick={() => setRes(null)}>Cancelar</button>
          </div>
          <p className="mt-2 text-[11px] text-slate-500">Guardar sustituye la lista importada anterior. Las referencias que coinciden con un producto de serie lo reemplazan.</p>
        </div>
      )}
    </div>
  );
}
