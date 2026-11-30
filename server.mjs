import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync, existsSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { selectMissions, madridDate, giftGiver } from './src/logic.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
const backgrounds = join(root, 'fotos_background');
const collagePhotos = existsSync(backgrounds)
  ? readdirSync(backgrounds, {withFileTypes:true})
      .filter(entry => entry.isFile() && /\.jpe?g$/i.test(entry.name))
      .map(entry => ({path:join(backgrounds,entry.name)}))
      .map(photo => ({...photo,size:statSync(photo.path).size}))
      .sort((a,b) => a.size-b.size)
  : [];
const data = process.env.DATA_DIR || join(root, 'data');
mkdirSync(join(data, 'photos'), { recursive: true });
const db = new DatabaseSync(join(data, 'calendar.sqlite'));
db.exec(`PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS config (id INTEGER PRIMARY KEY CHECK(id=1), value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, name TEXT NOT NULL, salt TEXT NOT NULL, hash TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id INTEGER NOT NULL, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS days (key TEXT PRIMARY KEY, value TEXT NOT NULL);`);
const defaults = { first: 0, count: 3, categories: ['Cariño', 'Risas', 'Movimiento'], missions: [
  { id: '1', text: 'Di «te quiero» de cuatro formas diferentes', category: 'Cariño' },
  { id: '2', text: 'Da cinco abrazos, sin prisa', category: 'Cariño' },
  { id: '3', text: 'Cuenta tu recuerdo favorito de los dos', category: 'Cariño' },
  { id: '4', text: 'Da un beso de película', category: 'Cariño' },
  { id: '5', text: 'Baila durante treinta segundos sin música', category: 'Risas' },
  { id: '6', text: 'Haz tu mejor imitación de un personaje', category: 'Risas' },
  { id: '7', text: 'Inventa un piropo navideño', category: 'Risas' },
  { id: '8', text: 'Canta el estribillo de un villancico', category: 'Risas' },
  { id: '9', text: 'Haz cinco flexiones (¡a tu manera!)', category: 'Movimiento' },
  { id: '10', text: 'Haz diez sentadillas', category: 'Movimiento' },
  { id: '11', text: 'Aguanta diez segundos sobre una pierna', category: 'Movimiento' },
  { id: '12', text: 'Da una vuelta por la habitación como un reno', category: 'Movimiento' }
] };
const config = () => JSON.parse(db.prepare('SELECT value FROM config WHERE id=1').get()?.value || JSON.stringify(defaults));
const users = () => db.prepare('SELECT id, name FROM users ORDER BY id').all();
const attempts = new Map();
const cleanupAttempts = setInterval(() => { for (const [ip, item] of attempts) if (item.until < Date.now()) attempts.delete(ip); }, 60000);
cleanupAttempts.unref();
const saveDay = (key, value) => db.prepare('INSERT OR REPLACE INTO days VALUES (?,?)').run(key, JSON.stringify(value));
function lockedFirst(prefix) {
  const row = db.prepare('SELECT value FROM days WHERE key GLOB ? ORDER BY CAST(substr(key, 6) AS INTEGER) LIMIT 1').get(prefix + ':*');
  if (!row) return null;
  const { day, giver } = JSON.parse(row.value);
  return giftGiver(day, giver);
}
function dayRecord(key, n, settings) {
  const saved = db.prepare('SELECT value FROM days WHERE key=?').get(key);
  if (saved) return JSON.parse(saved.value);
  const value = { day: n, giver: giftGiver(n, settings.first), missions: selectMissions(settings), done: [], message: '', photo: null };
  saveDay(key, value); return value;
}
function fail(status, message) { const e = new Error(message); e.status = status; throw e; }
async function body(req) {
  const chunks = []; let length = 0;
  for await (const chunk of req) { length += chunk.length; if (length > 9_000_000) fail(413, 'La imagen es demasiado grande.'); chunks.push(chunk); }
  try { return JSON.parse(Buffer.concat(chunks).toString() || '{}'); } catch { fail(400, 'Datos no válidos.'); }
}
const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  const url = new URL(req.url, 'http://localhost');
  const json = (value, status=200) => { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(value)); };
  try {
    if (url.pathname.startsWith('/api/')) {
      const origin = req.headers.origin;
      if (origin && new URL(origin).host !== req.headers.host) fail(403, 'Origen no permitido.');
      if (req.method === 'GET' && url.pathname === '/api/status') return json({ setup: users().length === 2, users: users() });
      if (req.method === 'POST' && url.pathname === '/api/setup') {
        if (users().length) fail(409, 'El calendario ya está configurado.');
        const b = await body(req);
        if (!Array.isArray(b.users) || b.users.length !== 2 || b.users.some(u => typeof u.name !== 'string' || !u.name.trim() || u.name.length > 40 || typeof u.password !== 'string' || u.password.length < 8 || u.password.length > 200)) fail(400, 'Escribe dos nombres y contraseñas de al menos 8 caracteres.');
        db.exec('BEGIN');
        try { b.users.forEach((u, i) => { const salt = randomBytes(16).toString('hex'); db.prepare('INSERT INTO users VALUES (?,?,?,?)').run(i, u.name.trim(), salt, scryptSync(u.password, salt, 64).toString('hex')); }); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
        return json({ ok: true });
      }
      if (req.method === 'POST' && url.pathname === '/api/login') {
        const ip = req.socket.remoteAddress;
        const rate = attempts.get(ip);
        if (rate && rate.until > Date.now() && rate.count >= 12) fail(429, 'Demasiados intentos. Espera 15 minutos.');
        const currentRate = rate && rate.until > Date.now() ? rate : { count: 0, until: Date.now()+900000 };
        currentRate.count++; attempts.set(ip, currentRate);
        const b = await body(req); const user = db.prepare('SELECT * FROM users WHERE id=?').get(Number(b.id));
        if (!user || typeof b.password !== 'string' || b.password.length > 200 || !timingSafeEqual(Buffer.from(user.hash, 'hex'), scryptSync(b.password, user.salt, 64))) fail(401, 'La contraseña no es correcta.');
        attempts.delete(ip);
        const token = randomBytes(32).toString('hex');
        db.prepare('DELETE FROM sessions WHERE expires < ?').run(Date.now());
        db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(token, user.id, Date.now()+30*86400000);
        res.setHeader('Set-Cookie', `session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000${process.env.COOKIE_SECURE === 'true' ? '; Secure' : ''}`);
        return json({ ok: true });
      }
      const token = req.headers.cookie?.match(/(?:^|; )session=([a-f0-9]{64})(?:;|$)/)?.[1];
      const session = token && db.prepare('SELECT user_id FROM sessions WHERE token=? AND expires>?').get(token, Date.now());
      if (!session) fail(401, 'Entra para ver vuestro calendario.');
      if (req.method === 'POST' && url.pathname === '/api/logout') { db.prepare('DELETE FROM sessions WHERE token=?').run(token); res.setHeader('Set-Cookie', 'session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'); return json({ ok: true }); }
      const preview = url.searchParams.get('preview') === '1';
      const date = madridDate(); const today = date.startsWith('2026-12-') ? Math.min(24, Number(date.slice(-2))) : date > '2026-12-24' ? 24 : 0;
      const settings = config();
      if (req.method === 'GET' && url.pathname === '/api/state') {
        const records = db.prepare('SELECT key, value FROM days').all().filter(r => r.key.startsWith(preview ? 'demo:' : 'real:')).map(r => JSON.parse(r.value));
        const first = lockedFirst(preview ? 'demo' : 'real') ?? lockedFirst('real');
        return json({ me: session.user_id, users: users(), settings: session.user_id === 0 ? { ...settings, first: first ?? settings.first } : null, firstLocked: first !== null, today, date, records, preview, collage: collagePhotos.map((_,i)=>'/api/collage/'+i) });
      }
      if (req.method === 'PUT' && url.pathname === '/api/settings') {
        if (session.user_id !== 0) fail(403, 'Solo la primera cuenta puede cambiar la configuración.');
        const b = await body(req);
        if (![0,1].includes(b.first) || !Number.isInteger(b.count) || b.count < 1 || b.count > 6 || !Array.isArray(b.categories) || !b.categories.length || b.categories.some(c => typeof c !== 'string' || c.length > 40) || !Array.isArray(b.missions) || b.missions.length > 200 || b.missions.some(m => typeof m.id !== 'string' || typeof m.text !== 'string' || !m.text.trim() || m.text.length > 300 || !b.categories.includes(m.category)) || new Set(b.missions.map(m => m.id)).size !== b.missions.length || b.missions.length < b.count) fail(400, 'Revisa las misiones: debe haber suficientes para la selección diaria.');
        const realFirst = lockedFirst('real');
        const first = (preview ? lockedFirst('demo') : null) ?? realFirst;
        if (first !== null && b.first !== first) fail(409, 'El primer turno ya está fijado porque hay días abiertos.');
        db.prepare('INSERT OR REPLACE INTO config VALUES (1,?)').run(JSON.stringify({ ...b, first: realFirst ?? (first === null ? b.first : config().first) })); return json({ ok:true });
      }
      const match = url.pathname.match(/^\/api\/days\/(\d+)$/);
      if (match) {
        const n = Number(match[1]); if (n<1 || n>24 || (!preview && n>today)) fail(403, 'Este día todavía guarda su sorpresa.');
        const prefix = preview ? 'demo' : 'real';
        const key = `${prefix}:${n}`;
        if (!['GET', 'PATCH'].includes(req.method)) fail(405, 'Método no permitido.');
        const b = req.method === 'PATCH' ? await body(req) : null;
        const currentSettings = config();
        const first = lockedFirst(prefix) ?? lockedFirst('real') ?? currentSettings.first;
        const record = dayRecord(key, n, { ...currentSettings, first });
        if (req.method === 'GET') return json(record);
        if (req.method === 'PATCH') {
          if ('done' in b) {
            if (record.giver === session.user_id) fail(403, 'Las misiones las completa quien recibe.');
            if (!Array.isArray(b.done) || b.done.some(id => !record.missions.some(m => m.id === id))) fail(400, 'Misión no válida.');
            record.done = [...new Set(b.done)];
          }
          if ('message' in b) { if (record.giver !== session.user_id) fail(403, 'La dedicatoria la escribe quien regala.'); if (typeof b.message !== 'string' || b.message.length > 3000) fail(400, 'La dedicatoria admite hasta 3000 caracteres.'); record.message = b.message; }
          if ('photo' in b) {
            if (record.giver !== session.user_id) fail(403, 'La foto la sube quien regala.');
            if (typeof b.photo !== 'string' || !b.photo.startsWith('data:image/jpeg;base64,')) fail(400, 'Usa una foto en formato JPEG.');
            const buffer = Buffer.from(b.photo.split(',')[1], 'base64'); if (buffer.length>6_000_000 || buffer[0]!==255 || buffer[1]!==216) fail(400, 'Foto no válida o demasiado grande.');
            const name = `${randomBytes(16).toString('hex')}.jpg`; writeFileSync(join(data,'photos', name), buffer); record.photo = name;
          }
          saveDay(key, record); return json(record);
        }
      }
      if (req.method === 'GET' && /^\/api\/photos\/[a-f0-9]{32}\.jpg$/.test(url.pathname)) {
        const path = join(data, 'photos', url.pathname.split('/').pop()); if (!existsSync(path)) fail(404, 'Foto no encontrada.');
        res.writeHead(200, {'Content-Type':'image/jpeg','Cache-Control':'private, max-age=3600'}); return res.end(readFileSync(path));
      }
      const collage = url.pathname.match(/^\/api\/collage\/(\d+)$/);
      if (req.method === 'GET' && collage) {
        const photo = collagePhotos[Number(collage[1])];
        if (!photo) fail(404, 'Foto no encontrada.');
        res.writeHead(200, {'Content-Type':'image/jpeg','Cache-Control':'private, no-store'});
        return res.end(readFileSync(photo.path));
      }
      fail(404, 'No encontrado.');
    }
    if (!['GET','HEAD'].includes(req.method)) fail(405,'Método no permitido.');
    const pathname = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
    if (!/^[a-zA-Z0-9._/-]+$/.test(pathname) || pathname.includes('..')) fail(404,'No encontrado.');
    const path = join(root,'public',pathname); if (!existsSync(path)) fail(404,'No encontrado.');
    const types = { '.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml','.png':'image/png','.webmanifest':'application/manifest+json' };
    res.writeHead(200, {'Content-Type': types[extname(path)] || 'application/octet-stream', 'Cache-Control':'no-cache'}); res.end(readFileSync(path));
  } catch (e) { json({error: e.status ? e.message : 'No se ha podido guardar. Inténtalo de nuevo.'}, e.status || 500); if (!e.status) console.error(e); }
});
server.listen(Number(process.env.PORT || 3000), '0.0.0.0', () => console.log('Calendario E&N: http://localhost:'+server.address().port));
