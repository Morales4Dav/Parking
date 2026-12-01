import type { Team, User } from '../types';

/** Usuarios simulados del MVP (fase 2: Supabase + SSO M365). */
/** Modo local: usuarios simulados. Modo servidor: directorio real (setDirectory tras iniciar sesión). */
export let USERS: User[] = [
  { id: 'u-admin', name: 'Administrador', email: 'admin@demo.local', role: 'admin' },
  { id: 'u-dm', name: 'David Morales', email: 'david@demo.local', role: 'comercial', teamId: 't-centro' },
  { id: 'u-lg', name: 'Laura Gómez', email: 'laura@demo.local', role: 'comercial', teamId: 't-centro' },
  { id: 'u-pr', name: 'Pablo Ruiz', email: 'pablo@demo.local', role: 'preventa', teamId: 't-preventa' },
  { id: 'u-in', name: 'Instalador externo', email: 'instalador@demo.local', role: 'invitado' },
];

export let TEAMS: Team[] = [
  { id: 't-centro', name: 'Comercial Zona Centro' },
  { id: 't-preventa', name: 'Preventa' },
];

export const ROLE_LABEL: Record<User['role'], string> = {
  admin: 'Administrador',
  comercial: 'Comercial',
  preventa: 'Preventa',
  invitado: 'Invitado',
};

export const initials = (name: string) =>
  name.split(' ').map((s) => s[0]).slice(0, 2).join('').toUpperCase();

export function setDirectory(users: User[], teams: Team[]) {
  USERS = users;
  TEAMS = teams;
}
