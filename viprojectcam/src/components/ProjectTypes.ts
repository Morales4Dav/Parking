import type { Category, ProjectType } from '../types';

export const PROJECT_TYPES: { id: ProjectType; title: string; subtitle: string; bullets: string[]; color: string }[] = [
  { id: 'generico', title: 'Genérico', subtitle: 'Todo el catálogo y todas las herramientas', bullets: ['Cámaras IP, PTZ, térmicas y LPR', 'Analíticas', 'Todos los asistentes'], color: 'bg-navy' },
  { id: 'perimetral', title: 'Perimetral', subtitle: 'Térmicas con analítica', bullets: ['Térmicas y bi-espectro', 'Analítica externa o de cámara', 'Asistente de perímetro'], color: 'bg-purple-700' },
  { id: 'lpr', title: 'LPR', subtitle: 'Lectura de matrículas', bullets: ['Cámaras LPR', 'Asistente de carril', 'Ángulos y px de matrícula'], color: 'bg-sky-700' },
];

/** Tipos que se pueden elegir (el antiguo «Vídeo CCTV» se sigue abriendo como genérico). */
export const TYPE_LABEL: Record<ProjectType, string> = { generico: 'Genérico', cctv: 'Vídeo CCTV', perimetral: 'Perimetral', lpr: 'LPR' };

/** Categorías de catálogo visibles por tipo de proyecto (el tipo solo filtra). */
export const CATEGORIES_FOR: Record<ProjectType, Category[]> = {
  generico: ['ip', 'ptz', 'termica', 'lpr'],
  cctv: ['ip', 'ptz', 'termica'],
  perimetral: ['termica', 'ip', 'ptz'],
  lpr: ['lpr', 'ip', 'ptz'],
};
