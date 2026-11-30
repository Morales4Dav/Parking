import { useState } from 'react';
import { USERS, ROLE_LABEL, initials } from '../data/users';
import { useStore, useCurrentUser } from '../store/store';

export default function UserMenu() {
  const user = useCurrentUser();
  const login = useStore((s) => s.login);
  const [open, setOpen] = useState(false);
  if (!user) return null;
  return (
    <div className="relative">
      <button
        onClick={() => setOpen(!open)}
        className="grid h-9 w-9 place-items-center rounded-full bg-orange-500 text-sm font-bold text-navy"
        title={user.name}
      >
        {initials(user.name)}
      </button>
      {open && (
        <div className="absolute right-0 top-11 z-50 w-64 rounded-xl border bg-white p-2 text-slate-800 shadow-xl">
          <div className="px-2 py-1 text-xs text-slate-500">Sesión simulada · cambiar de usuario</div>
          {USERS.map((u) => (
            <button
              key={u.id}
              onClick={() => { login(u.id); setOpen(false); }}
              className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-sm hover:bg-slate-100 ${u.id === user.id ? 'font-semibold' : ''}`}
            >
              <span>{u.name}</span>
              <span className="text-xs text-slate-500">{ROLE_LABEL[u.role]}</span>
            </button>
          ))}
          <hr className="my-1" />
          <button onClick={() => login(null)} className="w-full rounded-lg px-2 py-1.5 text-left text-sm text-red-600 hover:bg-red-50">
            Cerrar sesión
          </button>
        </div>
      )}
    </div>
  );
}
