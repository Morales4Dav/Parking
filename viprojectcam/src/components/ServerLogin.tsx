import { useState } from 'react';
import { api } from '../api';
import { boot, type ServerUser } from '../sync';
import Logo from './Logo';
import { buildLabel } from '../data/catalog';

/** Entrar o crear cuenta (modo servidor). Registro libre con email corporativo. */
export default function ServerLogin({ onReady }: { onReady: () => void }) {
  const [mode, setMode] = useState<'entrar' | 'registro'>('entrar');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (mode === 'registro' && password !== password2) return setError('Las contraseñas no coinciden');
    setBusy(true);
    try {
      const r = await api<{ user: ServerUser }>('POST', mode === 'entrar' ? '/api/auth/login' : '/api/auth/register', mode === 'entrar' ? { email, password } : { name, email, password });
      await boot(r.user);
      onReady();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid h-full place-items-center bg-navy p-4">
      <form onSubmit={submit} className="w-full max-w-[420px] rounded-2xl bg-white p-8 shadow-2xl">
        <div className="mb-6 inline-block rounded-lg bg-navy px-3 py-2"><Logo /></div>
        <div className="mb-5 flex gap-1 rounded-lg bg-slate-100 p-1 text-sm font-semibold">
          {(['entrar', 'registro'] as const).map((m) => (
            <button key={m} type="button" onClick={() => { setMode(m); setError(null); }} className={`flex-1 rounded-md py-1.5 ${mode === m ? 'bg-white shadow' : 'text-slate-500'}`}>
              {m === 'entrar' ? 'Entrar' : 'Crear cuenta'}
            </button>
          ))}
        </div>
        {mode === 'registro' && (
          <label className="mb-3 block">
            <span className="label">Nombre y apellidos</span>
            <input id="reg-name" className="input" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} required />
          </label>
        )}
        <label className="mb-3 block">
          <span className="label">Email {mode === 'registro' && <span className="font-normal text-slate-400">(corporativo de Visiotech)</span>}</span>
          <input id="login-email" className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </label>
        <label className="mb-3 block">
          <span className="label">Contraseña {mode === 'registro' && <span className="font-normal text-slate-400">(mínimo 8 caracteres)</span>}</span>
          <input id="login-password" className="input" type="password" autoComplete={mode === 'entrar' ? 'current-password' : 'new-password'} value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        {mode === 'registro' && (
          <label className="mb-3 block">
            <span className="label">Repite la contraseña</span>
            <input id="reg-password2" className="input" type="password" autoComplete="new-password" value={password2} onChange={(e) => setPassword2(e.target.value)} required />
          </label>
        )}
        {error && <div className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
        <button className="btn-primary w-full justify-center" disabled={busy}>{busy ? 'Un momento…' : mode === 'entrar' ? 'Entrar' : 'Crear cuenta'}</button>
        {mode === 'entrar' && <p className="mt-3 text-center text-xs text-slate-500">¿Has olvidado la contraseña? Pide al administrador que te la restablezca.</p>}
        <p className="mt-4 text-center text-xs text-slate-400">{buildLabel()}</p>
      </form>
    </div>
  );
}
