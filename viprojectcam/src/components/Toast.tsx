import { useEffect } from 'react';
import { useStore } from '../store/store';

export default function Toast() {
  const toast = useStore((s) => s.toast);
  const show = useStore((s) => s.showToast);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => show(null), 4500);
    return () => clearTimeout(t);
  }, [toast, show]);
  if (!toast) return null;
  return (
    <div className="fixed bottom-6 left-1/2 z-[100] -translate-x-1/2 rounded-lg bg-vt-ink px-4 py-3 text-sm text-white shadow-xl">
      {toast}
    </div>
  );
}
