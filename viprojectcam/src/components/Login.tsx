import { USERS, ROLE_LABEL, initials } from '../data/users';
import { useStore } from '../store/store';
import LoginLayout from './LoginLayout';

export default function Login() {
  const login = useStore((s) => s.login);
  return (
    <LoginLayout title="Bienvenido" subtitle="Versión de prueba en tu navegador: elige un usuario de ejemplo.">
      <div className="space-y-2">
        {USERS.map((u) => (
          <button key={u.id} onClick={() => login(u.id)} className="flex w-full items-center gap-3 rounded-lg border border-vt-line p-3 text-left hover:border-vt-red hover:bg-vt-soft">
            <span className="grid h-9 w-9 place-items-center rounded-full bg-vt-ink text-sm font-bold text-white">{initials(u.name)}</span>
            <span className="flex-1">
              <b className="block font-title text-[15px] text-vt-ink">{u.name}</b>
              <span className="text-xs text-vt-mute">{u.email}</span>
            </span>
            <span className="text-xs font-semibold text-vt-mute">{ROLE_LABEL[u.role]}</span>
          </button>
        ))}
      </div>
    </LoginLayout>
  );
}
