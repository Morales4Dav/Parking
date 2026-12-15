// Servidor de Viprojectcam: usuarios, proyectos compartidos, feedback y catálogo.
// Solo usa módulos integrados de Node.js (≥ 22.13): no hace falta `npm install` en el servidor.
//
//   node --no-warnings server/server.mjs
//
// Variables de entorno (ver server/README.md):
//   PORT (8080) · DATA_DIR (server/data) · STATIC_DIR (dist) · ALLOWED_EMAIL_DOMAINS · ADMIN_EMAILS · COOKIE_SECURE
import { createServer } from 'node:http';
import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, normalize, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from './db.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const env = process.env;
const PORT = Number(env.PORT ?? 8080);
const DATA_DIR = resolve(env.DATA_DIR ?? join(HERE, 'data'));
const STATIC_DIR = resolve(env.STATIC_DIR ?? join(HERE, '..', 'dist'));
const CATALOG_FILE = resolve(env.CATALOG_FILE ?? join(DATA_DIR, 'catalog.json'));
const DOMAINS = (env.ALLOWED_EMAIL_DOMAINS ?? 'visiotechsecurity.com,visiotech.es,visiotech.com').split(',').map((d) => d.trim().toLowerCase()).filter(Boolean);
const ADMINS = (env.ADMIN_EMAILS ?? '').split(',').map((d) => d.trim().toLowerCase()).filter(Boolean);
const COOKIE = 'vpc_session';
const COOKIE_SECURE = env.COOKIE_SECURE === '1';
const SESSION_DAYS = 30;
const MAX_BODY = 40 * 1024 * 1024; // proyectos con planos en imagen

const db = openDb(join(DATA_DIR, 'viprojectcam.db'));
const now = () => new Date().toISOString();
const uid = (p) => `${p}-${randomUUID().slice(0, 13)}`;

/* ---------------- contraseñas y sesiones ---------------- */

function hashPassword(pw) {
  const salt = randomBytes(16);
  const hash = scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}
function checkPassword(pw, stored) {
  const [, s, h] = String(stored).split('$');
  if (!s || !h) return false;
  const want = Buffer.from(h, 'base64');
  const got = scryptSync(pw, Buffer.from(s, 'base64'), want.length, { N: 16384, r: 8, p: 1 });
  return timingSafeEqual(want, got);
}
const sha = (t) => createHash('sha256').update(t).digest('hex');
const tempPassword = () => randomBytes(9).toString('base64url');

/** Registra una acción para las estadísticas (no guarda contenido, solo qué, quién y cuándo). */
function logEvent(userId, kind, projectId = null) {
  try {
    db.prepare('INSERT INTO events (user_id, kind, project_id, created_at) VALUES (?,?,?,?)').run(userId, kind, projectId, now());
  } catch { /* las estadísticas nunca deben romper una petición */ }
}

function newSession(res, userId) {
  logEvent(userId, 'acceso');
  const token = randomBytes(32).toString('base64url');
  const exp = new Date(Date.now() + SESSION_DAYS * 864e5).toISOString();
  db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?,?,?,?)').run(sha(token), userId, now(), exp);
  db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(now(), userId);
  res.setHeader('Set-Cookie', `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${SESSION_DAYS * 86400}${COOKIE_SECURE ? '; Secure' : ''}`);
}

function sessionUser(req) {
  const m = (req.headers.cookie ?? '').match(new RegExp(`(?:^|; )${COOKIE}=([^;]+)`));
  if (!m) return null;
  const row = db.prepare(`SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?`).get(sha(m[1]), now());
  return row && row.active ? row : null;
}

const LANGS = ['es', 'en', 'it', 'pt', 'de', 'fr'];
const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email, role: u.role, teamId: u.team_id ?? undefined, mustChangePassword: !!u.must_change_password, lang: u.lang ?? undefined });

/* ---------------- utilidades http ---------------- */

class HttpError extends Error {
  constructor(status, msg, extra) { super(msg); this.status = status; this.extra = extra; }
}
const fail = (status, msg, extra) => { throw new HttpError(status, msg, extra); };

function send(res, status, body, headers = {}) {
  const data = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(data);
}

async function readJson(req) {
  if (!/application\/json/.test(req.headers['content-type'] ?? '')) fail(415, 'Se esperaba JSON');
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > MAX_BODY) fail(413, 'Demasiado grande');
    chunks.push(c);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { fail(400, 'JSON no válido'); }
}

const str = (v, max = 500) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

// Frena intentos de contraseña: 10 fallos por IP cada 10 minutos
const attempts = new Map();
function throttle(req) {
  const ip = req.socket.remoteAddress ?? '?';
  const a = attempts.get(ip);
  if (a && a.until > Date.now() && a.n >= 10) fail(429, 'Demasiados intentos. Prueba en unos minutos.');
  return {
    bad: () => { const x = attempts.get(ip); attempts.set(ip, x && x.until > Date.now() ? { n: x.n + 1, until: x.until } : { n: 1, until: Date.now() + 600_000 }); },
    ok: () => attempts.delete(ip),
  };
}

/* ---------------- permisos de proyectos ---------------- */

function permission(user, projectRow) {
  if (!projectRow) return null;
  if (projectRow.owner_id === user.id) return 'propietario';
  if (user.role === 'admin') return 'editar';
  const rows = db.prepare('SELECT permission FROM shares WHERE project_id = ? AND (user_id = ? OR (team_id IS NOT NULL AND team_id = ?))').all(projectRow.id, user.id, user.team_id ?? '');
  if (rows.some((r) => r.permission === 'editar')) return 'editar';
  return rows.length ? 'ver' : null;
}

const sharesOf = (projectId) =>
  db.prepare('SELECT user_id, team_id, permission FROM shares WHERE project_id = ?').all(projectId)
    .map((s) => ({ ...(s.user_id ? { userId: s.user_id } : {}), ...(s.team_id ? { teamId: s.team_id } : {}), permission: s.permission }));

function summaryOf(p) {
  const cams = Array.isArray(p.floors) ? p.floors.reduce((n, f) => n + (f.devices?.length ?? 0), 0) : 0;
  return { client: p.client, type: p.type, base: p.base, address: p.address, cameraCount: cams, createdAt: p.createdAt,
    ...(typeof p.thumb === 'string' && p.thumb.startsWith('data:image/') && p.thumb.length < 200000 ? { thumb: p.thumb } : {}) };
}

/* ---------------- rutas ---------------- */

const routes = [];
const route = (method, pattern, handler, { auth = true, admin = false } = {}) => routes.push({ method, pattern, handler, auth, admin });

// Autenticación
route('POST', /^\/api\/auth\/register$/, async (req, res) => {
  const t = throttle(req);
  const b = await readJson(req);
  const email = str(b.email, 200).toLowerCase();
  const name = str(b.name, 120);
  const password = typeof b.password === 'string' ? b.password : '';
  const domain = email.split('@')[1] ?? '';
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) fail(400, 'Email no válido');
  if (!DOMAINS.includes(domain)) { t.bad(); fail(403, `Solo se pueden registrar emails de: ${DOMAINS.join(', ')}`); }
  if (name.length < 2) fail(400, 'Escribe tu nombre');
  if (password.length < 8) fail(400, 'La contraseña debe tener al menos 8 caracteres');
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) fail(409, 'Ya existe una cuenta con ese email');
  const noAdmin = !db.prepare("SELECT 1 FROM users WHERE role = 'admin'").get();
  const role = ADMINS.includes(email) || (noAdmin && ADMINS.length === 0) ? 'admin' : 'comercial';
  const id = uid('u');
  db.prepare('INSERT INTO users (id, email, name, role, pass_hash, created_at) VALUES (?,?,?,?,?,?)').run(id, email, name, role, hashPassword(password), now());
  t.ok();
  newSession(res, id);
  send(res, 201, { user: publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(id)) });
}, { auth: false });

route('POST', /^\/api\/auth\/login$/, async (req, res) => {
  const t = throttle(req);
  const b = await readJson(req);
  const u = db.prepare('SELECT * FROM users WHERE email = ?').get(str(b.email, 200).toLowerCase());
  if (!u || !checkPassword(String(b.password ?? ''), u.pass_hash)) { t.bad(); fail(401, 'Email o contraseña incorrectos'); }
  if (!u.active) fail(403, 'Tu cuenta está desactivada. Habla con el administrador.');
  t.ok();
  newSession(res, u.id);
  send(res, 200, { user: publicUser(u) });
}, { auth: false });

route('POST', /^\/api\/auth\/logout$/, async (req, res) => {
  const m = (req.headers.cookie ?? '').match(new RegExp(`(?:^|; )${COOKIE}=([^;]+)`));
  if (m) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha(m[1]));
  send(res, 200, { ok: true }, { 'Set-Cookie': `${COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0` });
}, { auth: false });

route('GET', /^\/api\/me$/, async (_req, res, me) => send(res, 200, { user: publicUser(me), domains: DOMAINS }));

// Idioma de la interfaz de cada usuario (le sigue en cualquier ordenador)
route('PUT', /^\/api\/me\/lang$/, async (req, res, me) => {
  const b = await readJson(req);
  if (!LANGS.includes(b.lang)) fail(400, 'Idioma no válido');
  db.prepare('UPDATE users SET lang = ? WHERE id = ?').run(b.lang, me.id);
  send(res, 200, { ok: true });
});

route('POST', /^\/api\/me\/password$/, async (req, res, me) => {
  const b = await readJson(req);
  if (!checkPassword(String(b.current ?? ''), me.pass_hash)) fail(400, 'La contraseña actual no es correcta');
  if (String(b.next ?? '').length < 8) fail(400, 'La nueva contraseña debe tener al menos 8 caracteres');
  db.prepare('UPDATE users SET pass_hash = ?, must_change_password = 0 WHERE id = ?').run(hashPassword(String(b.next)), me.id);
  send(res, 200, { ok: true });
});

// Directorio (para compartir y mostrar nombres)
route('GET', /^\/api\/directory$/, async (_req, res) => {
  const users = db.prepare('SELECT * FROM users WHERE active = 1 ORDER BY name').all().map((u) => ({ id: u.id, name: u.name, email: u.email, role: u.role, teamId: u.team_id ?? undefined }));
  const teams = db.prepare('SELECT * FROM teams ORDER BY name').all();
  send(res, 200, { users, teams });
});

// Catálogo (solo con sesión: son datos internos)
route('GET', /^\/api\/catalog$/, async (req, res) => {
  if (!existsSync(CATALOG_FILE)) return send(res, 200, []);
  const st = statSync(CATALOG_FILE);
  const etag = `"${st.size}-${st.mtimeMs}"`;
  if (req.headers['if-none-match'] === etag) { res.writeHead(304); return res.end(); }
  send(res, 200, readFileSync(CATALOG_FILE), { ETag: etag, 'Cache-Control': 'private, no-cache' });
});

// Grabadores (datos internos, como el catálogo)
const NVR_FILE = join(DATA_DIR, 'nvr.json');
route('GET', /^\/api\/nvr$/, async (_req, res) => {
  if (!existsSync(NVR_FILE)) return send(res, 200, []);
  send(res, 200, readFileSync(NVR_FILE), { 'Cache-Control': 'private, no-cache' });
});

// Productos de comunicaciones importados desde Excel (los sube un administrador; los leen todos)
const NETPRODUCTS_FILE = join(DATA_DIR, 'netproducts.json');
const NET_KINDS = ['rack', 'caja', 'switch', 'radio', 'antena', 'utp', 'fibra'];
route('GET', /^\/api\/netproducts$/, async (_req, res) => {
  if (!existsSync(NETPRODUCTS_FILE)) return send(res, 200, []);
  send(res, 200, readFileSync(NETPRODUCTS_FILE), { 'Cache-Control': 'private, no-cache' });
});
route('PUT', /^\/api\/netproducts$/, async (req, res, me) => {
  const b = await readJson(req);
  if (!Array.isArray(b.products) || b.products.length > 5000) fail(400, 'Lista de productos no válida');
  const clean = b.products
    .filter((p) => p && typeof p === 'object' && str(p.id, 80) && NET_KINDS.includes(p.kind) && !String(p.id).startsWith('GEN-'))
    .map((p) => JSON.parse(JSON.stringify({
      id: str(p.id, 80), kind: p.kind, brand: str(p.brand, 80), name: str(p.name, 300), note: str(p.note, 500) || undefined, kit2: p.kit2 === true || undefined,
      radio: p.radio && typeof p.radio === 'object' ? Object.fromEntries(Object.entries(p.radio).filter(([, v]) => typeof v === 'number' || typeof v === 'boolean' || v === 'ptp' || v === 'ptmp')) : undefined,
      antenna: p.antenna && typeof p.antenna === 'object' ? Object.fromEntries(Object.entries(p.antenna).filter(([, v]) => typeof v === 'number')) : undefined,
    })));
  const tmp = `${NETPRODUCTS_FILE}.tmp`;
  writeFileSync(tmp, JSON.stringify(clean));
  renameSync(tmp, NETPRODUCTS_FILE);
  logEvent(me.id, 'productos_red_importados');
  send(res, 200, { count: clean.length });
}, { admin: true });

// Proyectos
route('GET', /^\/api\/projects$/, async (_req, res, me) => {
  const rows = me.role === 'admin'
    ? db.prepare('SELECT id, owner_id, name, summary, version, updated_at FROM projects').all()
    : db.prepare(`SELECT DISTINCT p.id, p.owner_id, p.name, p.summary, p.version, p.updated_at FROM projects p
        LEFT JOIN shares s ON s.project_id = p.id
        WHERE p.owner_id = ? OR s.user_id = ? OR (s.team_id IS NOT NULL AND s.team_id = ?)`).all(me.id, me.id, me.team_id ?? '');
  send(res, 200, rows.map((r) => ({
    id: r.id, ownerId: r.owner_id, name: r.name, ...JSON.parse(r.summary), version: r.version, updatedAt: r.updated_at,
    shares: sharesOf(r.id), permission: permission(me, r),
  })));
});

route('GET', /^\/api\/projects\/([\w-]+)$/, async (_req, res, me, [id]) => {
  const row = db.prepare('SELECT * FROM projects WHERE id = ?').get(id);
  const perm = permission(me, row);
  if (!perm) fail(404, 'Proyecto no encontrado');
  const project = { ...JSON.parse(row.data), id: row.id, ownerId: row.owner_id, shares: sharesOf(row.id) };
  logEvent(me.id, 'proyecto_abierto', id);
  send(res, 200, { project, version: row.version, permission: perm });
});

route('PUT', /^\/api\/projects\/([\w-]+)$/, async (req, res, me, [id]) => {
  const b = await readJson(req);
  const p = b.project;
  if (!p || typeof p !== 'object' || !Array.isArray(p.floors)) fail(400, 'Proyecto no válido');
  const row = db.prepare('SELECT * FROM projects WHERE id = ?').get(id);
  const ts = now();
  const shares = (Array.isArray(p.shares) ? p.shares : [])
    .filter((s) => (s.userId || s.teamId) && (s.permission === 'ver' || s.permission === 'editar'))
    .slice(0, 200);
  const writeShares = () => {
    db.prepare('DELETE FROM shares WHERE project_id = ?').run(id);
    const ins = db.prepare('INSERT INTO shares (project_id, user_id, team_id, permission) VALUES (?,?,?,?)');
    for (const s of shares) ins.run(id, s.userId ?? null, s.teamId ?? null, s.permission);
  };
  if (!row) {
    // Proyecto nuevo: el propietario es quien lo crea
    const data = { ...p, id, ownerId: me.id, shares: [] };
    db.prepare('INSERT INTO projects (id, owner_id, name, data, summary, version, updated_at, updated_by) VALUES (?,?,?,?,?,?,?,?)')
      .run(id, me.id, str(p.name, 200) || 'Proyecto', JSON.stringify(data), JSON.stringify(summaryOf(p)), 1, ts, me.id);
    writeShares();
    logEvent(me.id, 'proyecto_creado', id);
    return send(res, 201, { version: 1, updatedAt: ts });
  }
  const perm = permission(me, row);
  if (perm !== 'propietario' && perm !== 'editar') fail(403, 'No tienes permiso para editar este proyecto');
  if (typeof b.baseVersion === 'number' && b.baseVersion !== row.version) {
    const who = db.prepare('SELECT name FROM users WHERE id = ?').get(row.updated_by)?.name;
    fail(409, `Otro usuario${who ? ` (${who})` : ''} ha guardado cambios en este proyecto`, { version: row.version });
  }
  // Solo el propietario decide con quién se comparte
  if (perm === 'propietario') writeShares();
  const data = { ...p, id, ownerId: row.owner_id, shares: sharesOf(id) };
  const version = row.version + 1;
  db.prepare('UPDATE projects SET name = ?, data = ?, summary = ?, version = ?, updated_at = ?, updated_by = ? WHERE id = ?')
    .run(str(p.name, 200) || row.name, JSON.stringify(data), JSON.stringify(summaryOf(p)), version, ts, me.id, id);
  send(res, 200, { version, updatedAt: ts });
});

route('DELETE', /^\/api\/projects\/([\w-]+)$/, async (_req, res, me, [id]) => {
  const row = db.prepare('SELECT * FROM projects WHERE id = ?').get(id);
  if (!row) return send(res, 200, { ok: true });
  if (row.owner_id !== me.id && me.role !== 'admin') fail(403, 'Solo el propietario puede eliminar el proyecto');
  db.prepare('DELETE FROM projects WHERE id = ?').run(id);
  logEvent(me.id, 'proyecto_borrado', id);
  send(res, 200, { ok: true });
});

// Actividad que solo conoce el navegador (descargas)
const CLIENT_EVENTS = ['informe_pdf', 'excel_material', 'excel_importado'];
route('POST', /^\/api\/events$/, async (req, res, me) => {
  const b = await readJson(req);
  if (!CLIENT_EVENTS.includes(b.kind)) fail(400, 'Evento no válido');
  logEvent(me.id, b.kind, typeof b.projectId === 'string' ? b.projectId.slice(0, 64) : null);
  send(res, 200, { ok: true });
});

// Estadísticas de uso (solo administradores)
route('GET', /^\/api\/admin\/stats$/, async (_req, res) => {
  const day = 864e5;
  const t = Date.now();
  const since30 = new Date(t - 30 * day).toISOString();
  const users = db.prepare('SELECT id, name, email, role, active, created_at, last_login_at FROM users ORDER BY name').all();
  const ev = db.prepare('SELECT user_id, kind, created_at FROM events WHERE created_at >= ?').all(new Date(t - 84 * day).toISOString());
  const per = new Map(users.map((u) => [u.id, { projects: 0, cameras: 0, lastProject: null, accesos30: 0, abiertos30: 0, creados30: 0, informes30: 0, excel30: 0 }]));
  const products = new Map();
  const byType = {};
  let cameras = 0;
  const created = [];
  for (const r of db.prepare('SELECT id, owner_id, data, updated_at FROM projects').all()) {
    let d;
    try { d = JSON.parse(r.data); } catch { continue; }
    const devs = (d.floors ?? []).flatMap((f) => f.devices ?? []);
    cameras += devs.length;
    for (const dv of devs) if (!dv.parentId) products.set(dv.productId, (products.get(dv.productId) ?? 0) + 1);
    const type = d.type === 'cctv' ? 'generico' : d.type ?? 'generico';
    byType[type] = (byType[type] ?? 0) + 1;
    if (d.createdAt) created.push(d.createdAt);
    const u = per.get(r.owner_id);
    if (u) {
      u.projects++;
      u.cameras += devs.length;
      if (!u.lastProject || r.updated_at > u.lastProject) u.lastProject = r.updated_at;
    }
  }
  const key = { acceso: 'accesos30', proyecto_abierto: 'abiertos30', proyecto_creado: 'creados30', informe_pdf: 'informes30', excel_material: 'excel30' };
  for (const e of ev) {
    const u = per.get(e.user_id);
    if (u && e.created_at >= since30 && key[e.kind]) u[key[e.kind]]++;
  }
  // Semanas (lunes) de las últimas 12
  const monday = (iso) => { const d = new Date(iso); const k = (d.getUTCDay() + 6) % 7; d.setUTCHours(0, 0, 0, 0); d.setUTCDate(d.getUTCDate() - k); return d.toISOString().slice(0, 10); };
  const weeks = [];
  for (let i = 11; i >= 0; i--) weeks.push({ week: monday(new Date(t - i * 7 * day).toISOString()), proyectos: 0, accesos: 0, informes: 0, usuarios: new Set() });
  const wk = new Map(weeks.map((w) => [w.week, w]));
  for (const c of created) { const w = wk.get(monday(c)); if (w) w.proyectos++; }
  for (const e of ev) {
    const w = wk.get(monday(e.created_at));
    if (!w) continue;
    if (e.kind === 'acceso') w.accesos++;
    if (e.kind === 'informe_pdf') w.informes++;
    if (e.user_id) w.usuarios.add(e.user_id);
  }
  const active30 = new Set(ev.filter((e) => e.created_at >= since30).map((e) => e.user_id));
  for (const u of users) if (u.last_login_at && u.last_login_at >= since30) active30.add(u.id);
  send(res, 200, {
    totals: {
      users: users.length,
      activeUsers30: active30.size,
      projects: [...per.values()].reduce((n, u) => n + u.projects, 0),
      projects30: created.filter((c) => c >= since30).length,
      cameras,
      informes30: ev.filter((e) => e.kind === 'informe_pdf' && e.created_at >= since30).length,
      excel30: ev.filter((e) => e.kind === 'excel_material' && e.created_at >= since30).length,
    },
    weekly: weeks.map((w) => ({ week: w.week, proyectos: w.proyectos, accesos: w.accesos, informes: w.informes, usuarios: w.usuarios.size })),
    users: users.map((u) => ({ id: u.id, name: u.name, email: u.email, role: u.role, active: !!u.active, createdAt: u.created_at, lastLoginAt: u.last_login_at, ...per.get(u.id) })),
    topProducts: [...products.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([productId, count]) => ({ productId, count })),
    byType,
  });
}, { admin: true });

// Feedback
route('POST', /^\/api\/feedback$/, async (req, res, me) => {
  const b = await readJson(req);
  const kind = ['error', 'mejora', 'soporte', 'otro'].includes(b.kind) ? b.kind : 'otro';
  const text = str(b.text, 5000);
  if (text.length < 3) fail(400, 'Escribe el comentario');
  const shot = typeof b.screenshot === 'string' && /^data:image\/(jpeg|png);base64,/.test(b.screenshot) && b.screenshot.length < 4_000_000 ? b.screenshot : null;
  const id = uid('fb');
  db.prepare('INSERT INTO feedback (id, user_id, kind, text, context, screenshot, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)')
    .run(id, me.id, kind, text, JSON.stringify(b.context ?? {}).slice(0, 20000), shot, now(), now());
  send(res, 201, { id });
});

route('GET', /^\/api\/feedback$/, async (_req, res, me) => {
  const sql = `SELECT f.id, f.user_id, u.name AS user_name, u.email AS user_email, f.kind, f.text, f.context, f.status, f.admin_note,
    f.created_at, f.updated_at, f.screenshot IS NOT NULL AS has_shot FROM feedback f JOIN users u ON u.id = f.user_id`;
  const rows = me.role === 'admin' ? db.prepare(`${sql} ORDER BY f.created_at DESC`).all() : db.prepare(`${sql} WHERE f.user_id = ? ORDER BY f.created_at DESC`).all(me.id);
  send(res, 200, rows.map((r) => ({
    id: r.id, userId: r.user_id, userName: r.user_name, userEmail: r.user_email, kind: r.kind, text: r.text,
    context: JSON.parse(r.context || '{}'), status: r.status, adminNote: r.admin_note ?? '', createdAt: r.created_at, updatedAt: r.updated_at, hasScreenshot: !!r.has_shot,
  })));
});

route('GET', /^\/api\/feedback\/([\w-]+)\/screenshot$/, async (_req, res, me, [id]) => {
  const r = db.prepare('SELECT user_id, screenshot FROM feedback WHERE id = ?').get(id);
  if (!r?.screenshot || (r.user_id !== me.id && me.role !== 'admin')) fail(404, 'Sin captura');
  const [, mime, b64] = r.screenshot.match(/^data:(image\/\w+);base64,(.*)$/);
  send(res, 200, Buffer.from(b64, 'base64'), { 'Content-Type': mime, 'Cache-Control': 'private, max-age=3600' });
});

route('PATCH', /^\/api\/feedback\/([\w-]+)$/, async (req, res, _me, [id]) => {
  const b = await readJson(req);
  const status = ['nuevo', 'revisando', 'hecho', 'descartado'].includes(b.status) ? b.status : undefined;
  const r = db.prepare('SELECT * FROM feedback WHERE id = ?').get(id);
  if (!r) fail(404, 'No existe');
  db.prepare('UPDATE feedback SET status = ?, admin_note = ?, updated_at = ? WHERE id = ?').run(status ?? r.status, b.adminNote != null ? str(b.adminNote, 2000) : r.admin_note, now(), id);
  send(res, 200, { ok: true });
}, { admin: true });

// Administración de usuarios y equipos
route('GET', /^\/api\/admin\/users$/, async (_req, res) => {
  send(res, 200, db.prepare('SELECT * FROM users ORDER BY created_at').all().map((u) => ({
    ...publicUser(u), active: !!u.active, createdAt: u.created_at, lastLoginAt: u.last_login_at,
  })));
}, { admin: true });

route('POST', /^\/api\/admin\/users$/, async (req, res) => {
  const b = await readJson(req);
  const email = str(b.email, 200).toLowerCase();
  const role = ['admin', 'comercial', 'preventa', 'invitado'].includes(b.role) ? b.role : 'invitado';
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) fail(400, 'Email no válido');
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) fail(409, 'Ya existe una cuenta con ese email');
  const pw = tempPassword();
  const id = uid('u');
  db.prepare('INSERT INTO users (id, email, name, role, team_id, pass_hash, must_change_password, created_at) VALUES (?,?,?,?,?,?,1,?)')
    .run(id, email, str(b.name, 120) || email, role, b.teamId || null, hashPassword(pw), now());
  send(res, 201, { id, tempPassword: pw });
}, { admin: true });

route('PATCH', /^\/api\/admin\/users\/([\w-]+)$/, async (req, res, me, [id]) => {
  const b = await readJson(req);
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!u) fail(404, 'No existe');
  const role = ['admin', 'comercial', 'preventa', 'invitado'].includes(b.role) ? b.role : u.role;
  const active = typeof b.active === 'boolean' ? (b.active ? 1 : 0) : u.active;
  if (id === me.id && (role !== 'admin' || !active)) fail(400, 'No puedes quitarte el rol de administrador ni desactivarte');
  db.prepare('UPDATE users SET name = ?, role = ?, team_id = ?, active = ? WHERE id = ?')
    .run(str(b.name, 120) || u.name, role, b.teamId === undefined ? u.team_id : b.teamId || null, active, id);
  if (!active) db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
  send(res, 200, { ok: true });
}, { admin: true });

route('POST', /^\/api\/admin\/users\/([\w-]+)\/reset$/, async (_req, res, _me, [id]) => {
  const pw = tempPassword();
  const r = db.prepare('UPDATE users SET pass_hash = ?, must_change_password = 1 WHERE id = ?').run(hashPassword(pw), id);
  if (!r.changes) fail(404, 'No existe');
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
  send(res, 200, { tempPassword: pw });
}, { admin: true });

route('POST', /^\/api\/admin\/teams$/, async (req, res) => {
  const b = await readJson(req);
  const name = str(b.name, 120);
  if (!name) fail(400, 'Escribe el nombre del equipo');
  const id = uid('t');
  db.prepare('INSERT INTO teams (id, name) VALUES (?,?)').run(id, name);
  send(res, 201, { id });
}, { admin: true });

route('DELETE', /^\/api\/admin\/teams\/([\w-]+)$/, async (_req, res, _me, [id]) => {
  db.prepare('DELETE FROM teams WHERE id = ?').run(id);
  send(res, 200, { ok: true });
}, { admin: true });

/* ---------------- ficheros de la app ---------------- */

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2' };

function serveStatic(req, res) {
  const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let file = normalize(join(STATIC_DIR, url));
  if (!file.startsWith(STATIC_DIR)) return send(res, 403, { error: 'No' });
  if (!existsSync(file) || statSync(file).isDirectory()) file = join(STATIC_DIR, 'index.html');
  if (!existsSync(file)) return send(res, 404, { error: 'Falta compilar la app (npm run build:server)' });
  const immutable = url.startsWith('/assets/');
  res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache' });
  res.end(readFileSync(file));
}

/** Fotos pequeñas de producto (THUMB de Atlas): data/thumbs/<nombre>.jpg */
const THUMBS_DIR = join(DATA_DIR, 'thumbs');
function serveThumb(path, res) {
  const name = decodeURIComponent(path.slice('/thumbs/'.length));
  if (!/^[\w.-]+\.(jpg|jpeg|png|webp)$/i.test(name)) return send(res, 404, { error: 'No existe' });
  const file = join(THUMBS_DIR, name);
  if (!existsSync(file)) return send(res, 404, { error: 'No existe' });
  const type = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' }[extname(file).toLowerCase()];
  res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'public, max-age=604800' });
  res.end(readFileSync(file));
}

/* ---------------- servidor ---------------- */

const server = createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  try {
    const path = new URL(req.url, 'http://x').pathname;
    if (path.startsWith('/thumbs/')) return serveThumb(path, res);
    if (!path.startsWith('/api/')) return serveStatic(req, res);
    for (const r of routes) {
      if (r.method !== req.method) continue;
      const m = path.match(r.pattern);
      if (!m) continue;
      let me = null;
      if (r.auth || r.admin) {
        me = sessionUser(req);
        if (!me) fail(401, 'Inicia sesión');
        if (r.admin && me.role !== 'admin') fail(403, 'Solo para administradores');
      }
      return await r.handler(req, res, me, m.slice(1));
    }
    fail(404, 'No existe');
  } catch (e) {
    if (e instanceof HttpError) return send(res, e.status, { error: e.message, ...(e.extra ?? {}) });
    console.error(e);
    send(res, 500, { error: 'Error interno' });
  }
});

// Limpieza de sesiones caducadas
setInterval(() => db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now()), 3600_000).unref();

server.listen(PORT, () => {
  console.log(`Viprojectcam en http://localhost:${PORT} · datos en ${DATA_DIR} · app en ${STATIC_DIR}`);
  console.log(`Registro permitido para: ${DOMAINS.join(', ')}${ADMINS.length ? ` · administradores: ${ADMINS.join(', ')}` : ' · el primer usuario registrado será administrador'}`);
});
