'use strict';
const crypto = require('node:crypto');
const express = require('express');
const C = require('./constants');
const { openDb, tx, newRegId } = require('./db');
const { validateRegistration, ticketForAge } = require('./validate');
const { internalEmail, customerEmail } = require('./emails');
const { createOutbox } = require('./outbox');
const { createForms } = require('./forms');
const { createLimiter } = require('./limiter');
const { adminPage } = require('./adminPage');
const ids = require('./ids');
const auth_ = require('./auth');
const zlib = require('node:zlib');
const fs = require('node:fs');
const path = require('node:path');

const csvCell = (v) => { v = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };

function createApp(opts) {
  const {
    db: dbFile = ':memory:', events, transport = null, from = 'Swalpa Chaos <no-reply@localhost>',
    internalTo = '', incidentTo = '', adminEmail = '', adminPassword = '', adminPasswordHash = '', idKey = null, idRetentionDays = 7,
    allowedOrigins = '', trustProxy = false, noindex = false,
    limits = {}, log = console, now = () => Date.now(), siteFile = ''
  } = opts;
  const db = openDb(dbFile);
  const outbox = createOutbox({ db, transport, from, log, now });
  const eventById = (id) => events.find((e) => e.id === id);
  const internalList = String(internalTo).split(',').map((s) => s.trim()).filter(Boolean);
  const origins = String(allowedOrigins).split(',').map((s) => s.trim()).filter(Boolean);

  const S = {
    byIdem: db.prepare('SELECT id FROM registrations WHERE idem_key=?'),
    dupe: db.prepare("SELECT 1 FROM registrations WHERE event_id=? AND email=? AND status!='cancelled'"),
    count: db.prepare("SELECT COUNT(*) n FROM registrations WHERE event_id=? AND status!='cancelled'"),
    insert: db.prepare('INSERT INTO registrations (id,idem_key,event_id,name,age,email,phone,food,residency,country,heard,notes,interests,ticket_id,ticket_name,amount,status,id_type,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)'),
    idPut: db.prepare('INSERT INTO id_docs (reg_id,side,mime,iv,tag,data,created_at) VALUES (?,?,?,?,?,?,?)'),
    idGet: db.prepare('SELECT mime,iv,tag,data FROM id_docs WHERE reg_id=? AND side=?'),
    idSides: db.prepare('SELECT reg_id, side FROM id_docs'),
    idDel: db.prepare('DELETE FROM id_docs WHERE reg_id=?'),
    idMark: db.prepare('UPDATE registrations SET id_purged_at=? WHERE id=?'),
    idHolders: db.prepare('SELECT DISTINCT r.id id, r.event_id event_id FROM registrations r JOIN id_docs d ON d.reg_id=r.id'),
    hist: db.prepare('INSERT INTO status_history (reg_id,at,status,note) VALUES (?,?,?,?)'),
    get: db.prepare('SELECT * FROM registrations WHERE id=?'),
    getBy: db.prepare('SELECT * FROM registrations WHERE id=? AND email=?'),
    histFor: db.prepare('SELECT at,status,note FROM status_history WHERE reg_id=? ORDER BY id'),
    setStatus: db.prepare('UPDATE registrations SET status=?, updated_at=? WHERE id=?'),
    counts: db.prepare('SELECT status, COUNT(*) n FROM registrations GROUP BY status'),
    mailState: db.prepare("SELECT reg_id, kind, status FROM outbox WHERE reg_id IN (SELECT id FROM registrations)")
  };

  const app = express();
  if (trustProxy) app.set('trust proxy', trustProxy === true ? 1 : trustProxy);
  app.disable('x-powered-by');

  app.use((req, res, next) => {
    res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store' });
    const o = req.get('Origin');
    if (o && (origins.includes('*') || origins.includes(o))) {
      res.set({ 'Access-Control-Allow-Origin': origins.includes('*') ? '*' : o, Vary: 'Origin', 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Max-Age': '600' });
    }
    if (req.method === 'OPTIONS') return res.status(204).end();
    next();
  });
  // The register endpoint carries two ID photos, so it gets a bigger (but still capped) body limit.
  // Its rate limiter runs first, so abusers are stopped before a large body is read.
  const smallJson = express.json({ limit: '20kb' });
  const bigJson = express.json({ limit: '8mb' });
  app.use((req, res, next) => (req.path === '/api/register' ? next() : smallJson(req, res, next)));
  const forms = createForms({ app, db, events, transport, from, internalTo, incidentTo, now, log });

  const regLimiter = createLimiter({ windowMs: limits.registerWindowMs || 3600e3, max: limits.registerMax || 30, message: 'Too many registrations from this connection. Please try again later or contact our team.', now });
  const lookupLimiter = createLimiter({ windowMs: limits.lookupWindowMs || 600e3, max: limits.lookupMax || 20, now });

  app.get('/api/health', (req, res) => res.json({ ok: true }));
  app.get('/api/events', (req, res) => res.json({ ok: true, events: events.map((event) => ({ id: event.id, open: !!event.open, capacity: event.capacity, remaining: event.capacity == null ? null : Math.max(0, event.capacity - S.count.get(event.id).n) })) }));

  /* ---------- the website itself (optional): one file, served from memory, compressed ---------- */
  let site = null;
  if (siteFile && fs.existsSync(siteFile)) {
    const raw = fs.readFileSync(siteFile);
    site = { raw, gz: zlib.gzipSync(raw, { level: 9 }), br: zlib.brotliCompressSync(raw), etag: '"' + crypto.createHash('sha1').update(raw).digest('hex').slice(0, 20) + '"' };
  }
  const serveSite = (req, res) => {
    if (!site) return res.status(404).json({ ok: false, error: 'Not found.' });
    const ae = String(req.get('Accept-Encoding') || '');
    const enc = /\bbr\b/.test(ae) ? 'br' : /\bgzip\b/.test(ae) ? 'gzip' : '';
    const body = enc === 'br' ? site.br : enc === 'gzip' ? site.gz : site.raw;
    res.set({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', ETag: site.etag, Vary: 'Accept-Encoding', 'X-Frame-Options': 'DENY', 'Content-Security-Policy': "frame-ancestors 'none'" });
    if (noindex) res.set('X-Robots-Tag', 'noindex, nofollow');
    if (enc) res.set('Content-Encoding', enc);
    if (req.get('If-None-Match') === site.etag) return res.status(304).end();
    res.set('Content-Length', String(body.length));
    return req.method === 'HEAD' ? res.end() : res.end(body);
  };
  app.get(['/', '/index.html'], serveSite);
  const staticDir = siteFile ? path.dirname(siteFile) : '';
  app.get('/robots.txt', (req, res) => {
    if (noindex) return res.type('text/plain').send('User-agent: *\nDisallow: /\n');
    if (!site) return res.status(404).end();
    return res.type('text/plain').send(fs.readFileSync(path.join(staticDir, 'robots.txt'), 'utf8'));
  });
  app.get('/sitemap.xml', (req, res) => {
    if (noindex || !site) return res.status(404).end();
    return res.type('application/xml').send(fs.readFileSync(path.join(staticDir, 'sitemap.xml'), 'utf8'));
  });



  /* ---------- public: register ---------- */
  app.post('/api/register', regLimiter, bigJson, (req, res) => {
    const b = req.body || {};
    const event = eventById(b.eventId);
    if (!event) return res.status(404).json({ ok: false, error: 'We could not find that party.' });
    if (!event.open) return res.status(409).json({ ok: false, error: `${event.name} is coming up next and is not open for registration yet.` });

    // Spam trap: bots fill the hidden field. Pretend success, store nothing.
    if (typeof b.website === 'string' && b.website.trim() !== '') {
      return res.status(201).json({ ok: true, ref: newRegId() });
    }

    if (event.requireId && !idKey) return res.status(503).json({ ok: false, error: 'Registration is temporarily unavailable. Please try again later or contact our team.' });
    const v = validateRegistration(b, event);
    if (!v.ok) return res.status(400).json({ ok: false, error: v.error, fields: v.fields });
    const d = v.value;
    // Encrypt ID photos before touching the database. Plain images are never stored.
    const sealed = [];
    if (d.front) sealed.push(['front', d.front.mime, d.front.buf]);
    if (d.back) sealed.push(['back', d.back.mime, d.back.buf]);

    let result;
    try {
      result = tx(db, () => {
        if (d.key) { const same = S.byIdem.get(d.key); if (same) return { ref: same.id, replay: true }; }
        if (S.dupe.get(event.id, d.email)) return { duplicate: true };
        if (event.capacity && S.count.get(event.id).n >= event.capacity) return { full: true };
        const t = now();
        let id = null;
        for (let i = 0; i < 5 && !id; i++) {
          const cand = newRegId();
          if (!S.get.get(cand)) id = cand;
        }
        if (!id) throw new Error('could not allocate registration id');
        S.insert.run(id, d.key, event.id, d.name, d.age, d.email, d.phone, d.food, d.residency, d.country, d.heard, d.notes, JSON.stringify(d.interests), d.ticket.id, d.ticket.name, d.ticket.price, 'received', d.idType, t, t);
        for (const [side, mime, buf] of sealed) { const e = ids.encrypt(idKey, id, side, buf); S.idPut.run(id, side, mime, e.iv, e.tag, e.data, t); }
        S.hist.run(id, t, 'received', 'Registration received.');
        const reg = S.get.get(id);
        // Emails are queued inside the same transaction, so a saved registration always has its emails queued.
        for (const to of internalList) outbox.enqueue(id, 'internal', to, internalEmail(reg, event, d.idType ? { type: d.idType, back: !!d.back } : null));
        outbox.enqueue(id, 'customer', reg.email, customerEmail(reg, event));
        return { ref: id };
      });
    } catch (e) {
      log.error(JSON.stringify({ level: 'error', event: 'register_failed', error: String(e.message || e) }));
      return res.status(500).json({ ok: false, error: 'Something went wrong on our side. Please try again in a moment. Your details are still filled in.' });
    }
    if (result.duplicate) return res.status(409).json({ ok: false, error: 'This email is already registered for this party. Check your inbox for your Registration ID, or contact our team.', fields: { email: 'Already registered.' } });
    if (result.full) return res.status(409).json({ ok: false, error: 'Sorry, this party is full.' });
    log.info(JSON.stringify({ level: 'info', event: 'registered', reg_id: result.ref, replay: !!result.replay }));
    outbox.processDue().catch(() => {}); // send now, never block the response
    res.status(result.replay ? 200 : 201).json({ ok: true, ref: result.ref });
  });

  /* ---------- public: status lookup (registration ID + email) ---------- */
  app.post('/api/status', lookupLimiter, (req, res) => {
    const ref = String((req.body || {}).ref || '').trim().toUpperCase();
    const email = String((req.body || {}).email || '').trim().toLowerCase();
    const reg = ref && email ? S.getBy.get(ref, email) : null;
    if (!reg) return res.status(404).json({ ok: false, error: 'Not found.' });
    const event = eventById(reg.event_id) || {};
    res.json({
      ok: true, ref: reg.id, status: reg.status, statusLabel: C.STATUS_LABEL[reg.status], eventId: reg.event_id, ticket: reg.ticket_name, amount: reg.amount, created: reg.created_at,
      venue: reg.status === 'confirmed' ? (event.venueNote || '') : '',
      history: S.histFor.all(reg.id).map((h) => ({ t: h.at, txt: h.note || C.STATUS_LABEL[h.status] }))
    });
  });

  /* ---------- admin: one team login (email + password), then a short-lived session ---------- */
  const adminEmailNorm = String(adminEmail || '').trim().toLowerCase();
  const pwHash = adminPasswordHash || (adminPassword ? auth_.hashPassword(adminPassword) : '');
  const adminOn = !!(adminEmailNorm && pwHash && auth_.isValidHash(pwHash));
  const sessionMs = limits.sessionMs || 8 * 3600e3;
  const failWindow = limits.adminWindowMs || 900e3, failMax = limits.adminMax || 10, globalMax = limits.adminGlobalMax || 50;
  const failsByIp = new Map(); let failsAll = [];
  const sessions = new Map(); // sha256(token) -> { exp }
  const sha = (x) => crypto.createHash('sha256').update(x).digest('hex');
  const recent = (arr) => { const t = now(); return arr.filter((x) => t - x.t < failWindow); };

  app.post('/api/admin/login', async (req, res) => {
    if (!adminOn) return res.status(503).json({ ok: false, error: 'The team login is not set up on the server yet.' });
    const ip = req.ip || 'unknown';
    const mine = recent(failsByIp.get(ip) || []); failsByIp.set(ip, mine);
    failsAll = recent(failsAll);
    if (mine.length >= failMax || failsAll.length >= globalMax) {
      res.set('Retry-After', String(Math.ceil(failWindow / 1000)));
      return res.status(429).json({ ok: false, error: 'Too many wrong attempts. Please wait 15 minutes and try again.' });
    }
    // Count the attempt before checking, so parallel guesses cannot slip past the limit. A correct login removes it.
    const rec = { t: now() }; mine.push(rec); failsAll.push(rec);
    const b = req.body || {};
    const emailOk = auth_.sameText(String(b.email || '').trim().toLowerCase(), adminEmailNorm);
    const pwOk = await auth_.verifyPassword(String(b.password || '').slice(0, 200), pwHash); // always run, so timing does not reveal which part was wrong
    if (!(emailOk && pwOk)) {
      log.warn(JSON.stringify({ level: 'warn', event: 'admin_login_failed', ip }));
      return res.status(401).json({ ok: false, error: 'Wrong email or password.' });
    }
    failsByIp.set(ip, mine.filter((x) => x !== rec)); failsAll = failsAll.filter((x) => x !== rec);
    const token = crypto.randomBytes(32).toString('base64url');
    const t = now();
    for (const [k, v] of sessions) if (v.exp <= t) sessions.delete(k);
    while (sessions.size >= 20) sessions.delete(sessions.keys().next().value);
    sessions.set(sha(token), { exp: t + sessionMs });
    log.info(JSON.stringify({ level: 'info', event: 'admin_login', ip }));
    res.json({ ok: true, token, expiresAt: t + sessionMs });
  });

  const auth = (req, res, next) => {
    if (!adminOn) return res.status(503).json({ ok: false, error: 'The team login is not set up on the server yet.' });
    const m = /^Bearer (.+)$/.exec(req.get('Authorization') || '');
    if (m) {
      const k = sha(m[1]), s = sessions.get(k);
      if (s && s.exp > now()) return next();
      if (s) sessions.delete(k);
    }
    return res.status(401).json({ ok: false, error: 'Please sign in again.' });
  };
  forms.registerAdmin(auth);

  app.post('/api/admin/logout', auth, (req, res) => {
    const m = /^Bearer (.+)$/.exec(req.get('Authorization') || '');
    if (m) sessions.delete(sha(m[1]));
    res.json({ ok: true });
  });

  app.get('/admin', (req, res) => {
    const nonce = crypto.randomBytes(16).toString('base64');
    res.set({ 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; img-src blob:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'` });
    res.send(adminPage(nonce, C));
  });

  const sidesOf = () => { const m = {}; for (const x of S.idSides.all()) (m[x.reg_id] = m[x.reg_id] || {})[x.side] = true; return m; };
  const regView = (r, mail, sides) => ({
    idType: r.id_type, idLabel: C.ID_LABEL[r.id_type] || '', idFront: !!(sides[r.id] && sides[r.id].front), idBack: !!(sides[r.id] && sides[r.id].back), idPurged: !!r.id_purged_at,
    id: r.id, event: (eventById(r.event_id) || {}).name || r.event_id, name: r.name, age: r.age, email: r.email, phone: r.phone, food: C.FOOD_LABEL[r.food], residency: C.RESIDENCY_LABEL[r.residency],
    country: r.country, heard: r.heard, notes: r.notes, interests: JSON.parse(r.interests || '[]'), ticket: r.ticket_name, amount: r.amount, status: r.status, created: r.created_at, updated: r.updated_at, mail: mail[r.id] || {}
  });

  app.get('/api/admin/registrations', auth, (req, res) => {
    const st = String(req.query.status || ''), q = String(req.query.q || '').toLowerCase();
    const mail = {};
    for (const m of S.mailState.all()) { (mail[m.reg_id] = mail[m.reg_id] || {})[m.kind] = m.status; }
    let rows = db.prepare('SELECT * FROM registrations ORDER BY created_at DESC').all();
    if (C.STATUSES.includes(st)) rows = rows.filter((r) => r.status === st);
    if (q) rows = rows.filter((r) => (r.id + r.name + r.email + r.phone).toLowerCase().includes(q));
    const sides = sidesOf();
    const counts = Object.fromEntries(C.STATUSES.map((s) => [s, 0]));
    for (const c of S.counts.all()) counts[c.status] = c.n;
    res.json({ ok: true, statuses: C.STATUSES.map((s) => ({ key: s, label: C.STATUS_LABEL[s] })), counts, registrations: rows.map((r) => regView(r, mail, sides)) });
  });

  app.post('/api/admin/registrations/:id/status', auth, (req, res) => {
    const status = (req.body || {}).status;
    if (!C.STATUSES.includes(status)) return res.status(400).json({ ok: false, error: 'Unknown status.' });
    const reg = S.get.get(req.params.id);
    if (!reg) return res.status(404).json({ ok: false, error: 'Registration not found.' });
    if (reg.status !== status) tx(db, () => { const t = now(); S.setStatus.run(status, t, reg.id); S.hist.run(reg.id, t, status, `Status changed to ${C.STATUS_LABEL[status]}.`); });
    res.json({ ok: true, status });
  });

  /* ---------- admin: ID photos (decrypted only here, only for a signed-in team member) ---------- */
  app.get('/api/admin/registrations/:id/id/:side', auth, (req, res) => {
    const side = req.params.side;
    if (side !== 'front' && side !== 'back') return res.status(404).json({ ok: false, error: 'Not found.' });
    const row = S.idGet.get(req.params.id, side);
    if (!row) return res.status(404).json({ ok: false, error: 'No ID photo on file.' });
    if (!idKey) return res.status(503).json({ ok: false, error: 'ID_ENCRYPTION_KEY is not set on the server.' });
    let buf;
    try { buf = ids.decrypt(idKey, req.params.id, side, row); }
    catch (e) { log.error(JSON.stringify({ level: 'error', event: 'id_decrypt_failed', reg_id: req.params.id })); return res.status(500).json({ ok: false, error: 'Could not open this photo. Check that ID_ENCRYPTION_KEY has not changed.' }); }
    log.info(JSON.stringify({ level: 'info', event: 'id_viewed', reg_id: req.params.id, side, ip: req.ip }));
    res.set({ 'Content-Type': row.mime, 'Content-Disposition': 'inline', 'Content-Security-Policy': "default-src 'none'; sandbox", 'Cache-Control': 'no-store' }).send(buf);
  });

  const deleteIds = (regId) => tx(db, () => { S.idDel.run(regId); S.idMark.run(now(), regId); });
  app.post('/api/admin/registrations/:id/id/delete', auth, (req, res) => {
    const reg = S.get.get(req.params.id);
    if (!reg) return res.status(404).json({ ok: false, error: 'Registration not found.' });
    deleteIds(reg.id);
    log.info(JSON.stringify({ level: 'info', event: 'id_deleted', reg_id: reg.id, by: 'team' }));
    res.json({ ok: true });
  });

  /** Deletes ID photos once the party is over (event start plus the retention days). Returns how many registrations were cleared. */
  function purgeExpiredIds() {
    let n = 0;
    for (const h of S.idHolders.all()) {
      const ev = eventById(h.event_id);
      if (!ev || !ev.startsAt) continue;
      if (now() >= Date.parse(ev.startsAt) + idRetentionDays * 86400e3) { deleteIds(h.id); n++; log.info(JSON.stringify({ level: 'info', event: 'id_deleted', reg_id: h.id, by: 'retention' })); }
    }
    return n;
  }

  app.get('/api/admin/emails', auth, (req, res) => {
    const st = String(req.query.status || '');
    const rows = db.prepare(`SELECT id,reg_id,kind,to_addr,subject,status,attempts,last_error,next_attempt_at,created_at,sent_at FROM outbox ${['pending', 'failed', 'sent'].includes(st) ? 'WHERE status=?' : ''} ORDER BY id DESC LIMIT 200`).all(...(['pending', 'failed', 'sent'].includes(st) ? [st] : []));
    res.json({ ok: true, emails: rows, configured: !!transport });
  });

  app.post('/api/admin/emails/:id/retry', auth, async (req, res) => {
    const row = await outbox.retryNow(Number(req.params.id));
    if (!row) return res.status(404).json({ ok: false, error: 'Email not found.' });
    res.json({ ok: true, status: row.status, error: row.last_error });
  });

  app.get('/api/admin/export.csv', auth, (req, res) => {
    const rows = db.prepare('SELECT * FROM registrations ORDER BY created_at').all();
    const head = ['Registration ID', 'Event', 'Name', 'Age', 'Email', 'Contact number', 'Food', 'Visiting or local', 'Country', 'Ticket', 'Amount INR', 'Status', 'Notes', 'Heard via', 'Interests', 'ID type', 'Registered'];
    const lines = [head].concat(rows.map((r) => [r.id, (eventById(r.event_id) || {}).name, r.name, r.age, r.email, r.phone, C.FOOD_LABEL[r.food], C.RESIDENCY_LABEL[r.residency], r.country, r.ticket_name, r.amount, C.STATUS_LABEL[r.status], r.notes, r.heard, JSON.parse(r.interests || '[]').join('; '), C.ID_LABEL[r.id_type] || '', new Date(r.created_at).toISOString()]));
    res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="registrations.csv"' }).send(lines.map((l) => l.map(csvCell).join(',')).join('\n'));
  });

  app.use('/api', (req, res) => res.status(404).json({ ok: false, error: 'Not found.' }));
  app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
    if (err && err.type === 'entity.parse.failed') return res.status(400).json({ ok: false, error: 'Invalid request.' });
    if (err && err.type === 'entity.too.large') return res.status(413).json({ ok: false, error: 'Request too large.' });
    log.error(JSON.stringify({ level: 'error', event: 'unhandled', error: String(err && err.message || err) }));
    res.status(500).json({ ok: false, error: 'Something went wrong.' });
  });

  return { app, db, outbox, forms, regLimiter, lookupLimiter, purgeExpiredIds, hasSite: !!site, close() { regLimiter.stop(); lookupLimiter.stop(); forms.stop(); db.close(); } };
}

module.exports = { createApp };
