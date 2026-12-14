// Base de datos SQLite (módulo integrado node:sqlite, Node ≥ 22.13). Sin dependencias externas.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export function openDb(file) {
  mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS teams (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      name TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('admin','comercial','preventa','invitado')),
      team_id TEXT REFERENCES teams(id) ON DELETE SET NULL,
      pass_hash TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      must_change_password INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      last_login_at TEXT
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL REFERENCES users(id),
      name TEXT NOT NULL,
      data TEXT NOT NULL,          -- proyecto completo en JSON (incluye planos)
      summary TEXT NOT NULL,       -- resumen para la lista (sin planos): cliente, tipo, base, nº cámaras
      version INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL,
      updated_by TEXT
    );

    CREATE TABLE IF NOT EXISTS shares (
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
      team_id TEXT REFERENCES teams(id) ON DELETE CASCADE,
      permission TEXT NOT NULL CHECK (permission IN ('ver','editar'))
    );
    CREATE INDEX IF NOT EXISTS shares_project ON shares(project_id);

    CREATE TABLE IF NOT EXISTS feedback (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      kind TEXT NOT NULL CHECK (kind IN ('error','mejora','otro')),
      text TEXT NOT NULL,
      context TEXT,                -- JSON: vista, proyecto, cámara, versión, navegador…
      screenshot TEXT,             -- data URL JPEG (opcional)
      status TEXT NOT NULL DEFAULT 'nuevo' CHECK (status IN ('nuevo','revisando','hecho','descartado')),
      admin_note TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    -- Actividad para las estadísticas de uso (accesos, proyectos, informes…)
    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT,
      kind TEXT NOT NULL,
      project_id TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS events_created ON events(created_at);
  `);
  // Migraciones: columnas añadidas después (las bases antiguas no las tienen)
  const cols = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
  if (!cols.includes('lang')) db.exec('ALTER TABLE users ADD COLUMN lang TEXT');
  return db;
}
