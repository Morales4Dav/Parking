import { useState } from 'react';
import { USERS, ROLE_LABEL, initials } from '../data/users';
import { useStore, useCurrentUser } from '../store/store';
import { api, SERVER_MODE } from '../api';
import { resetSync } from '../sync';
import ChangePassword from './ChangePassword';
import { buildLabel } from '../data/catalog';
import LangSelect from './LangSelect';

export default function UserMenu() {
  const user = useCurrentUser();
  const serverUser = useStore((s) => s.serverUser);
  const login = useStore((s) => s.login);
  const setView = useStore((s) => s.setView);
  const [open, setOpen] = useState(false);
  const [pw, setPw] = useState(false);
  const me = SERVER_MODE ? serverUser : user;
  if (!me) return null;

  const logout = async () => {
    if (SERVER_MODE) {
      await api('POST', '/api/auth/logout').catch(() => {});
      resetSync();
      location.reload();
    } else login(null);
  };

  return (
    <div className="relative">
      <button
        onClick={() => setOpen(!open)}
        className="grid h-9 w-9 place-items-center rounded-full bg-vt-ink text-sm font-bold text-white hover:bg-vt-red"
        title={me.name}
      >
        {initials(me.name)}
      </button>
      {open && (
        <div className="absolute right-0 top-11 z-50 w-64 rounded-xl border bg-white p-2 text-slate-800 shadow-xl" onMouseLeave={() => setOpen(false)}>
          {SERVER_MODE ? (
            <>
              <div className="px-2 py-1">
                <b className="block text-sm">{me.name}</b>
                <span className="text-xs text-slate-500">{me.email} · {ROLE_LABEL[me.role]}</span>
              </div>
              <hr className="my-1" />
              <button className="w-full rounded-lg px-2 py-1.5 text-left text-sm hover:bg-slate-100" onClick={() => { setView('feedback'); setOpen(false); }}>Mis comentarios</button>
              {me.role === 'admin' && (
                <button className="w-full rounded-lg px-2 py-1.5 text-left text-sm hover:bg-slate-100" onClick={() => { setView('admin'); setOpen(false); }}>Administración</button>
              )}
              <button className="w-full rounded-lg px-2 py-1.5 text-left text-sm hover:bg-slate-100" onClick={() => { setPw(true); setOpen(false); }}>Cambiar contraseña</button>
            </>
          ) : (
            <>
              <div className="px-2 py-1 text-xs text-slate-500">Sesión simulada · cambiar de usuario</div>
              {USERS.map((u) => (
                <button
                  key={u.id}
                  onClick={() => { login(u.id); setOpen(false); }}
                  className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-sm hover:bg-slate-100 ${u.id === me.id ? 'font-semibold' : ''}`}
                >
                  <span>{u.name}</span>
                  <span className="text-xs text-slate-500">{ROLE_LABEL[u.role]}</span>
                </button>
              ))}
            </>
          )}
          <hr className="my-1" />
          <label className="flex items-center justify-between gap-2 px-2 py-1 text-sm">
            <span>Idioma</span>
            <LangSelect />
          </label>
          <hr className="my-1" />
          <div className="px-2 py-1 text-[11px] text-slate-400">{buildLabel()}</div>
          <button onClick={logout} className="w-full rounded-lg px-2 py-1.5 text-left text-sm text-red-600 hover:bg-red-50">
            Cerrar sesión
          </button>
        </div>
      )}
      {pw && <ChangePassword onClose={() => setPw(false)} />}
    </div>
  );
}
