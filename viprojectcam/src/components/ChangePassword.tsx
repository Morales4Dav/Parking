import { useState } from 'react';
import { api } from '../api';
import { useStore } from '../store/store';

/** Cambiar contraseña. Obligatorio si el administrador la ha restablecido. */
export default function ChangePassword({ forced, onClose }: { forced?: boolean; onClose: () => void }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [next2, setNext2] = useState('');
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (next !== next2) return setError('Las contraseñas nuevas no coinciden');
    try {
      await api('POST', '/api/me/password', { current, next });
      const u = useStore.getState().serverUser;
      if (u) useStore.setState({ serverUser: { ...u, mustChangePassword: false } });
      useStore.getState().showToast('Contraseña cambiada');
      onClose();
    } catch (err) {
      setError((err as Error).message);
    }
  };
  return (
    <div className="fixed inset-0 z-[80] grid place-items-center bg-slate-900/50 p-4">
      <form onSubmit={submit} className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl">
        <h2 className="text-lg font-bold">Cambiar contraseña</h2>
        {forced && <p className="mb-2 text-sm text-slate-600">El administrador te ha dado una contraseña temporal: elige una nueva para seguir.</p>}
        <label className="mt-3 block"><span className="label">Contraseña actual</span><input id="pw-current" className="input" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required /></label>
        <label className="mt-3 block"><span className="label">Nueva (mínimo 8)</span><input id="pw-next" className="input" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} required /></label>
        <label className="mt-3 block"><span className="label">Repite la nueva</span><input id="pw-next2" className="input" type="password" autoComplete="new-password" value={next2} onChange={(e) => setNext2(e.target.value)} required /></label>
        {error && <div className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
        <div className="mt-4 flex justify-end gap-2">
          {!forced && <button type="button" className="btn-ghost" onClick={onClose}>Cancelar</button>}
          <button className="btn-primary">Guardar</button>
        </div>
      </form>
    </div>
  );
}
