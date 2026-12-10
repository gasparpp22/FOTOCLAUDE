const express = require('express'), multer = require('multer');
const fs = require('fs'), path = require('path'), crypto = require('crypto');

const PASSWORD = process.env.ADMIN_PASSWORD;
if (!PASSWORD || PASSWORD.length < 8) {
  console.error('Defina ADMIN_PASSWORD (mínimo 8 caracteres). Veja o LEIA-ME.');
  process.exit(1);
}
const PORT = process.env.PORT || 3000;
const THRESHOLD = Number(process.env.THRESHOLD || 0.5); // menor = mais rigoroso
const DATA = process.env.DATA_DIR || path.join(__dirname, 'data');
const FILES = path.join(DATA, 'fotos'), DB = path.join(DATA, 'db.json');
fs.mkdirSync(FILES, { recursive: true });

const db = fs.existsSync(DB) ? JSON.parse(fs.readFileSync(DB)) : { events: [], photos: [] };
const save = () => { fs.writeFileSync(DB + '.tmp', JSON.stringify(db)); fs.renameSync(DB + '.tmp', DB); };

const sessions = new Map(), attempts = new Map();
const app = express();
if (process.env.TRUST_PROXY) app.set('trust proxy', 1);
app.use(express.json({ limit: '200kb' }));
app.use(express.static(path.join(__dirname, 'public')));
const lib = path.join(__dirname, 'node_modules/@vladmandic/face-api');
app.use('/lib', express.static(path.join(lib, 'dist')));
app.use('/models', express.static(path.join(lib, 'model')));

function session(req) {
  const m = /(?:^|; )sid=([a-f0-9]+)/.exec(req.headers.cookie || '');
  const s = m && sessions.get(m[1]);
  return s && s.expires > Date.now() ? s : null;
}
function start(req, res, data) {
  const id = crypto.randomBytes(24).toString('hex');
  sessions.set(id, { ...data, expires: Date.now() + 12 * 3600e3 });
  const secure = req.secure ? '; Secure' : '';
  res.setHeader('Set-Cookie', `sid=${id}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200${secure}`);
  res.json({ ok: true });
}
// trava tentativas de adivinhar códigos e palavra-passe
function limit(req, res, next) {
  const now = Date.now();
  let a = attempts.get(req.ip);
  if (!a || a.reset < now) attempts.set(req.ip, a = { n: 0, reset: now + 15 * 60e3 });
  if (a.n >= 20) return res.status(429).json({ error: 'Demasiadas tentativas. Espere 15 minutos.' });
  a.n++;
  next();
}
const admin = (req, res, next) => session(req)?.admin ? next() : res.status(401).json({ error: 'Sem acesso' });
const guest = (req, res, next) => {
  const s = session(req);
  if (!s?.eventId || !db.events.some(e => e.id === s.eventId)) return res.status(401).json({ error: 'Entre com o código' });
  req.s = s; next();
};
const hash = v => crypto.createHash('sha256').update(String(v)).digest();
const validFace = d => Array.isArray(d) && d.length === 128 && d.every(Number.isFinite);

app.post('/api/admin/login', limit, (req, res) => {
  if (!crypto.timingSafeEqual(hash(req.body.password), hash(PASSWORD)))
    return res.status(401).json({ error: 'Palavra-passe errada' });
  start(req, res, { admin: true });
});
app.get('/api/admin/events', admin, (req, res) => res.json(db.events.map(e => ({
  ...e, photos: db.photos.filter(p => p.eventId === e.id).map(p => ({ id: p.id, faces: p.faces.length }))
}))));
app.post('/api/admin/events', admin, (req, res) => {
  const name = String(req.body.name || '').trim().slice(0, 80);
  if (!name) return res.status(400).json({ error: 'Falta o nome' });
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const code = Array.from({ length: 8 }, () => abc[crypto.randomInt(abc.length)]).join('');
  const e = { id: crypto.randomUUID(), name, code };
  db.events.push(e); save(); res.json(e);
});

const upload = multer({
  storage: multer.diskStorage({
    destination: FILES,
    filename: (req, f, cb) => cb(null, crypto.randomUUID() + (f.mimetype === 'image/png' ? '.png' : '.jpg'))
  }),
  limits: { fileSize: 30e6, files: 1, fieldSize: 5e6 },
  fileFilter: (req, f, cb) => cb(null, ['image/jpeg', 'image/png'].includes(f.mimetype))
});
app.post('/api/admin/events/:id/photos', admin, upload.single('photo'), (req, res) => {
  let faces;
  try { faces = JSON.parse(req.body.faces); } catch {}
  const ok = req.file && Array.isArray(faces) && faces.every(validFace) && db.events.some(e => e.id === req.params.id);
  if (!ok) {
    if (req.file) fs.unlinkSync(req.file.path);
    return res.status(400).json({ error: 'Foto inválida (use JPG ou PNG)' });
  }
  db.photos.push({ id: crypto.randomUUID(), eventId: req.params.id, file: req.file.filename, faces });
  save(); res.json({ ok: true });
});
function removePhotos(test) {
  db.photos.filter(test).forEach(p => fs.rmSync(path.join(FILES, p.file), { force: true }));
  db.photos = db.photos.filter(p => !test(p));
}
app.delete('/api/admin/photos/:id', admin, (req, res) => {
  removePhotos(p => p.id === req.params.id); save(); res.json({ ok: true });
});
app.delete('/api/admin/events/:id', admin, (req, res) => {
  removePhotos(p => p.eventId === req.params.id);
  db.events = db.events.filter(e => e.id !== req.params.id); save(); res.json({ ok: true });
});

app.post('/api/enter', limit, (req, res) => {
  const code = String(req.body.code || '').trim().toUpperCase();
  const e = db.events.find(e => e.code === code);
  if (!e) return res.status(401).json({ error: 'Código inválido' });
  start(req, res, { eventId: e.id, allowed: new Set() });
});
app.get('/api/event', guest, (req, res) => res.json({ name: db.events.find(e => e.id === req.s.eventId).name }));
app.post('/api/search', guest, (req, res) => {
  const me = req.body.face;
  if (!validFace(me)) return res.status(400).json({ error: 'Selfie inválida' });
  const dist = f => Math.sqrt(f.reduce((s, v, i) => s + (v - me[i]) ** 2, 0));
  const found = db.photos.filter(p => p.eventId === req.s.eventId && p.faces.some(f => dist(f) < THRESHOLD));
  req.s.allowed = new Set(found.map(p => p.id));
  res.json(found.map(p => p.id));
});
// um convidado só abre as fotos em que foi reconhecido
app.get('/api/photos/:id', (req, res) => {
  const s = session(req);
  if (!s || !(s.admin || s.allowed?.has(req.params.id))) return res.status(403).end();
  const p = db.photos.find(p => p.id === req.params.id);
  if (!p) return res.status(404).end();
  res.set('Cache-Control', 'private, no-store').sendFile(path.resolve(FILES, p.file));
});
app.use((err, req, res, next) => res.status(400).json({ error: 'Pedido inválido ou ficheiro demasiado grande' }));
app.listen(PORT, () => console.log(`FotoCloud em http://localhost:${PORT}  (administração: /admin.html)`));
