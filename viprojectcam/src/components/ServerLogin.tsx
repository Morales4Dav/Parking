import { useState } from 'react';
import { api } from '../api';
import { boot, type ServerUser } from '../sync';
import LoginLayout from './LoginLayout';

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
    <LoginLayout title={mode === 'entrar' ? 'Bienvenido' : 'Crear cuenta'} subtitle={mode === 'entrar' ? 'Entra con tu cuenta de Visiotech para diseñar instalaciones de CCTV.' : 'Con tu email de Visiotech. Al entrar ya puedes crear proyectos.'}>
      <form onSubmit={submit}>
        <div className="tabs mb-6">
          {(['entrar', 'registro'] as const).map((m) => (
            <button key={m} type="button" onClick={() => { setMode(m); setError(null); }} className={mode === m ? 'tab-on' : 'tab'}>
              {m === 'entrar' ? 'Entrar' : 'Crear cuenta'}
            </button>
          ))}
        </div>
        {mode === 'registro' && (
          <label className="mb-4 block">
            <span className="label">Nombre y apellidos</span>
            <input id="reg-name" className="input h-11" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} required />
          </label>
        )}
        <label className="mb-4 block">
          <span className="label">Email corporativo</span>
          <input id="login-email" className="input h-11" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </label>
        <label className="mb-4 block">
          <span className="label">Contraseña {mode === 'registro' && <span className="font-normal text-slate-400">(mínimo 8 caracteres)</span>}</span>
          <input id="login-password" className="input h-11" type="password" autoComplete={mode === 'entrar' ? 'current-password' : 'new-password'} value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        {mode === 'registro' && (
          <label className="mb-4 block">
            <span className="label">Repite la contraseña</span>
            <input id="reg-password2" className="input h-11" type="password" autoComplete="new-password" value={password2} onChange={(e) => setPassword2(e.target.value)} required />
          </label>
        )}
        {error && <div className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
        <button className="btn-primary mt-2 h-12 w-full justify-center text-[17px]" disabled={busy}>{busy ? 'Un momento…' : mode === 'entrar' ? 'Entrar' : 'Crear cuenta'}</button>
        {mode === 'entrar' && <p className="mt-4 text-center text-sm text-vt-mute">¿Has olvidado la contraseña? Pídesela al administrador.</p>}
      </form>
    </LoginLayout>
  );
}
