/** Cliente de la API del servidor (solo en la compilación para servidor). */
export const SERVER_MODE = typeof __SERVER__ !== 'undefined' && __SERVER__;

export class ApiError extends Error {
  constructor(public status: number, message: string, public data?: Record<string, unknown>) {
    super(message);
  }
}

export async function api<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
  const r = await fetch(path, {
    method,
    credentials: 'same-origin',
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  let data: unknown = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!r.ok) {
    const d = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
    throw new ApiError(r.status, typeof d.error === 'string' ? d.error : `Error ${r.status}`, d);
  }
  return data as T;
}

/** Anota una acción para las estadísticas de uso del administrador (solo en el servidor; nunca falla). */
export function track(kind: 'informe_pdf' | 'excel_material' | 'excel_importado', projectId?: string) {
  if (!SERVER_MODE) return;
  api('POST', '/api/events', { kind, projectId }).catch(() => {});
}
