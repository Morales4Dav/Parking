import { useEffect, useState } from 'react';
import { useStore, useCurrentUser, useOpenProject } from './store/store';
import Login from './components/Login';
import ProjectList from './components/ProjectList';
import Editor from './components/editor/Editor';
import Budget from './components/Budget';
import Toast from './components/Toast';

export default function App() {
  const [hydrated, setHydrated] = useState(useStore.persist.hasHydrated());
  useEffect(() => useStore.persist.onFinishHydration(() => setHydrated(true)), []);
  const user = useCurrentUser();
  const view = useStore((s) => s.view);
  const project = useOpenProject();

  if (!hydrated) return <div className="grid h-full place-items-center text-slate-500">Cargando…</div>;
  return (
    <>
      {!user ? <Login /> : view === 'editor' && project ? <Editor /> : view === 'presupuesto' && project ? <Budget /> : <ProjectList />}
      <Toast />
    </>
  );
}
