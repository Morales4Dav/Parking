import type { Project } from '../types';

export function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export const safeName = (s: string) => s.replace(/[^\w\-áéíóúñÁÉÍÓÚÑ ]+/g, '').trim().replace(/\s+/g, '_') || 'proyecto';

export function exportProjectJson(p: Project) {
  const blob = new Blob([JSON.stringify({ format: 'viprojectcam', version: 1, project: p }, null, 2)], { type: 'application/json' });
  downloadBlob(blob, `${safeName(p.name)}.viprojectcam.json`);
}

export async function readProjectJson(file: File): Promise<Project> {
  const data = JSON.parse(await file.text());
  const p = data?.format === 'viprojectcam' ? data.project : data;
  if (!p || !Array.isArray(p.floors) || typeof p.name !== 'string') throw new Error('El fichero no es un proyecto de Viprojectcam');
  return p as Project;
}
