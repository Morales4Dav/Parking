import { useEffect, useState } from 'react';
import { useStore, useCurrentUser, useOpenProject } from './store/store';
import { api, SERVER_MODE } from './api';
import { boot, type ServerUser } from './sync';
import Login from './components/Login';
import ServerLogin from './components/ServerLogin';
import ChangePassword from './components/ChangePassword';
import ProjectList from './components/ProjectList';
import Editor from './components/editor/Editor';
import Budget from './components/Budget';
import Toast from './components/Toast';
import { AdminPage, MyFeedbackPage } from './components/AdminPage';
import { loadLocalNetProducts } from './data/network';

// Sin servidor, los productos de red importados se guardan en este navegador
if (!SERVER_MODE) loadLocalNetProducts();

export default function App() {
  const [hydrated, setHydrated] = useState(useStore.persist.hasHydrated());
  useEffect(() => useStore.persist.onFinishHydration(() => setHydrated(true)), []);
  // Modo servidor: ¿hay sesión abierta?
  const [session, setSession] = useState<'comprobando' | 'si' | 'no'>(SERVER_MODE ? 'comprobando' : 'si');
  useEffect(() => {
    if (!SERVER_MODE || !hydrated) return;
    api<{ user: ServerUser }>('GET', '/api/me')
      .then((r) => boot(r.user))
      .then(() => setSession('si'))
      .catch(() => setSession('no'));
  }, [hydrated]);

  const user = useCurrentUser();
  const serverUser = useStore((s) => s.serverUser);
  const view = useStore((s) => s.view);
  const project = useOpenProject();

  if (!hydrated || session === 'comprobando') return <div className="grid h-full place-items-center text-slate-500">Cargando…</div>;
  if (SERVER_MODE && (session === 'no' || !serverUser)) return (<><ServerLogin onReady={() => setSession('si')} /><Toast /></>);

  const page = !user ? <Login />
    : view === 'editor' && project ? <Editor />
    : view === 'presupuesto' && project ? <Budget />
    : view === 'admin' && serverUser?.role === 'admin' ? <AdminPage />
    : view === 'feedback' ? <MyFeedbackPage />
    : <ProjectList />;
  return (
    <>
      {page}
      {SERVER_MODE && serverUser?.mustChangePassword && <ChangePassword forced onClose={() => {}} />}
      <Toast />
    </>
  );
}
