import { USERS, ROLE_LABEL, initials } from '../data/users';
import { useStore } from '../store/store';
import Logo from './Logo';
import { buildLabel } from '../data/catalog';

export default function Login() {
  const login = useStore((s) => s.login);
  return (
    <div className="grid h-full place-items-center bg-navy">
      <div className="w-[420px] rounded-2xl bg-white p-8 shadow-2xl">
        <div className="mb-6 inline-block rounded-lg bg-navy px-3 py-2"><Logo /></div>
        <h1 className="text-xl font-bold">Entrar</h1>
        <p className="mb-4 text-sm text-slate-500">Login simulado del prototipo. Elige un usuario de prueba.</p>
        <div className="space-y-2">
          {USERS.map((u) => (
            <button key={u.id} onClick={() => login(u.id)} className="flex w-full items-center gap-3 rounded-xl border p-3 text-left hover:border-blue-600 hover:bg-blue-50">
              <span className="grid h-9 w-9 place-items-center rounded-full bg-orange-500 text-sm font-bold text-navy">{initials(u.name)}</span>
              <span className="flex-1">
                <b className="block text-sm">{u.name}</b>
                <span className="text-xs text-slate-500">{u.email}</span>
              </span>
              <span className="text-xs font-semibold text-slate-600">{ROLE_LABEL[u.role]}</span>
            </button>
          ))}
        </div>
        <p className="mt-4 text-center text-xs text-slate-400">{buildLabel()}</p>
      </div>
    </div>
  );
}
