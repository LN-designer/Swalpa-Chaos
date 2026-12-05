'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { createApp } = require('../src/server');

const events = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'events.json'), 'utf8')).events;
const quiet = { info() {}, error() {}, warn() {} };
const PW = 'test-password-123'; // a throwaway test password, not a real one

function makeTransport() {
  const t = { sent: [], failing: false, async sendMail(m) { if (t.failing) throw new Error('SMTP down'); t.sent.push(m); } };
  return t;
}
async function boot(over = {}) {
  const transport = over.transport === undefined ? makeTransport() : over.transport;
  const srv = createApp(Object.assign({ db: ':memory:', events, transport, internalTo: 'team@example.com', adminEmail: 'team@example.com', adminPassword: PW, idKey: crypto.randomBytes(32), allowedOrigins: 'https://site.example', log: quiet }, over.opts || {}));
  const server = await new Promise((r) => { const s = srv.app.listen(0, '127.0.0.1', () => r(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (p, o = {}) => {
    const res = await fetch(base + p, Object.assign({}, o, { headers: Object.assign({ 'Content-Type': 'application/json' }, o.headers || {}) }, o.body && typeof o.body !== 'string' ? { body: JSON.stringify(o.body) } : {}));
    const text = await res.text(); let json = null; try { json = JSON.parse(text); } catch (_) {}
    return { status: res.status, json, text, headers: res.headers };
  };
  const a = { srv, server, call, transport, admin: {}, close: () => new Promise((r) => server.close(() => { srv.close(); r(); })) };
  a.relogin = async () => { const l = await call('/api/admin/login', { method: 'POST', body: { email: 'team@example.com', password: PW } }); if (l.json && l.json.token) a.admin = { Authorization: 'Bearer ' + l.json.token }; };
  if (over.login !== false) await a.relogin();
  return a;
}
const img = (magic, n = 3000) => Buffer.concat([Buffer.from(magic), crypto.randomBytes(n)]);
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0]), PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const url = (buf, mime = 'image/jpeg') => `data:${mime};base64,${buf.toString('base64')}`;
const FRONT = img(JPG), BACK = img(PNG);
const payload = (o = {}) => Object.assign({ eventId: 'strangers-chaotic-meet', key: 'key-' + Math.random().toString(36).slice(2) + 'abcdef', name: 'Asha Rao', age: 24, email: 'asha@example.com', dial: '+91', phone: '98765 43210', food: 'veg', residency: 'local', country: 'India', heard: 'Instagram', notes: 'No peanuts', interests: ['Live music', 'Film'], ageConfirmed: true, agreed: true, website: '', idType: 'aadhaar', idFront: url(FRONT), idBack: url(BACK, 'image/png'), idConsent: true }, o);
const tick = () => new Promise((r) => setTimeout(r, 60));

test('successful registration: stored, ID generated, both emails sent with the right subject', async () => {
  const a = await boot();
  const r = await a.call('/api/register', { method: 'POST', body: payload() });
  assert.equal(r.status, 201); assert.equal(r.json.ok, true);
  assert.match(r.json.ref, /^SC-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
  await tick();
  assert.equal(a.transport.sent.length, 2);
  const team = a.transport.sent.find((m) => m.to === 'team@example.com');
  const cust = a.transport.sent.find((m) => m.to === 'asha@example.com');
  assert.equal(team.subject, `New Registration Received | Asha Rao | ${r.json.ref}`);
  for (const must of [r.json.ref, 'Asha Rao', '9876543210', 'asha@example.com', 'Age 22 to 29', '₹888', 'No peanuts', 'Veg']) assert.ok(team.html.includes(must) || team.text.includes(must), 'team email missing ' + must);
  assert.ok(cust.text.includes(r.json.ref)); assert.ok(/not confirmed until payment/i.test(cust.text)); assert.ok(!/booking is confirmed\b(?! until)/i.test(cust.text.replace(/Once payment is received, we confirm your booking/, '')));
  const list = await a.call('/api/admin/registrations', { headers: a.admin });
  assert.equal(list.json.registrations.length, 1); assert.equal(list.json.registrations[0].status, 'received');
  await a.close();
});

test('price is decided by the server from age, whatever the client says', async () => {
  const a = await boot();
  for (const [age, price] of [[18, 777], [21, 777], [22, 888], [29, 888], [30, 999], [35, 999]]) {
    const r = await a.call('/api/register', { method: 'POST', body: payload({ age, email: `u${age}@example.com`, amount: 1, price: 1 }) });
    assert.equal(r.status, 201, 'age ' + age);
    const l = await a.call('/api/admin/registrations?q=' + `u${age}@example.com`, { headers: a.admin });
    assert.equal(l.json.registrations[0].amount, price, 'age ' + age);
  }
  await a.close();
});

test('capacity is enforced by the server and live availability reflects registrations', async () => {
  const oneSeat = events.map((e) => e.id === 'strangers-chaotic-meet' ? { ...e, capacity: 1 } : e);
  const a = await boot({ opts: { events: oneSeat } });
  const before = await a.call('/api/events');
  assert.equal(before.json.events.find((e) => e.id === 'strangers-chaotic-meet').remaining, 1);
  assert.equal((await a.call('/api/register', { method: 'POST', body: payload() })).status, 201);
  const after = await a.call('/api/events');
  assert.equal(after.json.events.find((e) => e.id === 'strangers-chaotic-meet').remaining, 0);
  assert.equal((await a.call('/api/register', { method: 'POST', body: payload({ email: 'second@example.com' }) })).status, 409);
  await a.close();
});

test('server-side validation rejects bad input with field messages', async () => {
  const a = await boot({ opts: { limits: { registerMax: 100 } } });
  const bad = [[{ name: 'A' }, 'name'], [{ age: 17 }, 'age'], [{ age: 36 }, 'age'], [{ age: 'abc' }, 'age'], [{ email: 'nope' }, 'email'], [{ phone: '12' }, 'phone'], [{ food: 'x' }, 'food'], [{ residency: '' }, 'residency'], [{ ageConfirmed: false }, 'ageok'], [{ agreed: false }, 'agree'], [{ idType: 'library-card' }, 'idtype'], [{ idFront: '' }, 'idfront'], [{ idBack: '' }, 'idback'], [{ idConsent: false }, 'idconsent']];
  for (const [o, field] of bad) {
    const r = await a.call('/api/register', { method: 'POST', body: payload(o) });
    assert.equal(r.status, 400, field); assert.ok(r.json.fields[field], field);
  }
  const list = await a.call('/api/admin/registrations', { headers: a.admin });
  assert.equal(list.json.registrations.length, 0);
  await a.close();
});

test('duplicates: same email blocked, repeated click with same key returns the same ID', async () => {
  const a = await boot();
  const p = payload();
  const r1 = await a.call('/api/register', { method: 'POST', body: p });
  const r2 = await a.call('/api/register', { method: 'POST', body: p });
  assert.equal(r2.status, 200); assert.equal(r2.json.ref, r1.json.ref);
  const r3 = await a.call('/api/register', { method: 'POST', body: payload({ email: 'ASHA@example.com' }) });
  assert.equal(r3.status, 409); assert.ok(r3.json.fields.email);
  await tick();
  assert.equal(a.transport.sent.length, 2, 'no extra emails for duplicates');
  const list = await a.call('/api/admin/registrations', { headers: a.admin });
  assert.equal(list.json.registrations.length, 1);
  await a.close();
});

test('concurrent identical submissions create one registration', async () => {
  const a = await boot();
  const p = payload({ email: 'race@example.com' });
  const rs = await Promise.all(Array.from({ length: 6 }, () => a.call('/api/register', { method: 'POST', body: p })));
  assert.equal(new Set(rs.map((r) => r.json.ref)).size, 1);
  const list = await a.call('/api/admin/registrations', { headers: a.admin });
  assert.equal(list.json.registrations.length, 1);
  await a.close();
});

test('coming-up-next and unknown events are not open for registration', async () => {
  const a = await boot();
  const r = await a.call('/api/register', { method: 'POST', body: payload({ eventId: 'foreign-meets-desi' }) });
  assert.equal(r.status, 409); assert.match(r.json.error, /coming up next/);
  const u = await a.call('/api/register', { method: 'POST', body: payload({ eventId: 'nope' }) });
  assert.equal(u.status, 404);
  await a.close();
});

test('spam: honeypot is silently dropped, and rate limit stops floods', async () => {
  const a = await boot({ opts: { limits: { registerMax: 3 } } });
  const h = await a.call('/api/register', { method: 'POST', body: payload({ website: 'http://spam.example', email: 'bot@example.com' }) });
  assert.equal(h.status, 201);
  const l = await a.call('/api/admin/registrations', { headers: a.admin });
  assert.equal(l.json.registrations.length, 0, 'bot registration not stored');
  await tick(); assert.equal(a.transport.sent.length, 0);
  const codes = [];
  for (let i = 0; i < 4; i++) codes.push((await a.call('/api/register', { method: 'POST', body: payload({ email: `f${i}@example.com` }) })).status);
  assert.deepEqual(codes.slice(-1), [429]);
  await a.close();
});

test('email failure: registration is still saved, failure is logged, retry delivers later', async () => {
  const transport = makeTransport(); transport.failing = true;
  let t = Date.now();
  const logs = []; const log = { info() {}, error: (m) => logs.push(m), warn() {} };
  const a = await boot({ transport, opts: { log, now: () => t } });
  const r = await a.call('/api/register', { method: 'POST', body: payload() });
  assert.equal(r.status, 201, 'customer still gets success');
  await tick();
  assert.equal(transport.sent.length, 0);
  assert.ok(logs.some((m) => m.includes('email_failed')), 'failure is logged');
  const emails = await a.call('/api/admin/emails', { headers: a.admin });
  assert.equal(emails.json.emails.length, 2); assert.ok(emails.json.emails.every((e) => e.status === 'pending' && e.attempts === 1 && /SMTP down/.test(e.last_error)));
  const list = await a.call('/api/admin/registrations', { headers: a.admin });
  assert.equal(list.json.registrations.length, 1);
  // SMTP comes back; the automatic retry worker (after the backoff) delivers both
  transport.failing = false; t += 61 * 1000;
  assert.equal(await a.srv.outbox.processDue(), 2);
  assert.equal(transport.sent.length, 2);
  const after = await a.call('/api/admin/emails?status=sent', { headers: a.admin });
  assert.equal(after.json.emails.length, 2);
  await a.close();
});

test('email failure: gives up after max attempts, then manual retry works', async () => {
  const transport = makeTransport(); transport.failing = true;
  let t = Date.now();
  const a = await boot({ transport, opts: { now: () => t, internalTo: '' } });
  await a.call('/api/register', { method: 'POST', body: payload() });
  for (let i = 0; i < 9; i++) { t += 3 * 3600e3; await a.srv.outbox.processDue(); }
  await a.relogin(); // the 8-hour session expired during the simulated days
  const failed = await a.call('/api/admin/emails?status=failed', { headers: a.admin });
  assert.equal(failed.json.emails.length, 1); assert.equal(failed.json.emails[0].attempts, 8);
  transport.failing = false;
  const rt = await a.call(`/api/admin/emails/${failed.json.emails[0].id}/retry`, { method: 'POST', headers: a.admin });
  assert.equal(rt.json.status, 'sent'); assert.equal(transport.sent.length, 1);
  await a.close();
});

test('SMTP not configured: registration saved, emails stay queued without burning attempts', async () => {
  const a = await boot({ transport: null });
  const r = await a.call('/api/register', { method: 'POST', body: payload() });
  assert.equal(r.status, 201);
  await a.srv.outbox.processDue();
  const e = await a.call('/api/admin/emails', { headers: a.admin });
  assert.equal(e.json.configured, false); assert.ok(e.json.emails.every((x) => x.status === 'pending' && x.attempts === 0));
  await a.close();
});

test('status lookup needs the ID and the matching email; venue only after confirmation', async () => {
  const a = await boot();
  const r = await a.call('/api/register', { method: 'POST', body: payload() });
  const ref = r.json.ref;
  assert.equal((await a.call('/api/status', { method: 'POST', body: { ref, email: 'other@example.com' } })).status, 404);
  assert.equal((await a.call('/api/status', { method: 'POST', body: { ref: 'SC-AAAA-AAAA', email: 'asha@example.com' } })).status, 404);
  let s = await a.call('/api/status', { method: 'POST', body: { ref: ref.toLowerCase(), email: ' ASHA@example.com ' } });
  assert.equal(s.json.status, 'received'); assert.equal(s.json.venue, '');
  assert.ok(!('phone' in s.json) && !('email' in s.json) && !('name' in s.json), 'no personal data returned');
  await a.call(`/api/admin/registrations/${ref}/status`, { method: 'POST', headers: a.admin, body: { status: 'confirmed' } });
  s = await a.call('/api/status', { method: 'POST', body: { ref, email: 'asha@example.com' } });
  assert.equal(s.json.status, 'confirmed'); assert.ok(s.json.venue.length > 0);
  assert.ok(s.json.history.length >= 2);
  await a.close();
});

test('admin: sign-in required, all six statuses can be set, bad status rejected', async () => {
  const a = await boot();
  const r = await a.call('/api/register', { method: 'POST', body: payload() });
  assert.equal((await a.call('/api/admin/registrations')).status, 401);
  assert.equal((await a.call('/api/admin/registrations', { headers: { Authorization: 'Bearer wrong' } })).status, 401);
  for (const s of ['contacted', 'payment_pending', 'payment_received', 'confirmed', 'cancelled', 'received']) {
    const u = await a.call(`/api/admin/registrations/${r.json.ref}/status`, { method: 'POST', headers: a.admin, body: { status: s } });
    assert.equal(u.status, 200, s);
    const l = await a.call('/api/admin/registrations?status=' + s, { headers: a.admin });
    assert.equal(l.json.registrations.length, 1, s);
  }
  assert.equal((await a.call(`/api/admin/registrations/${r.json.ref}/status`, { method: 'POST', headers: a.admin, body: { status: 'bogus' } })).status, 400);
  assert.equal((await a.call('/api/admin/registrations/SC-NOPE-NOPE/status', { method: 'POST', headers: a.admin, body: { status: 'confirmed' } })).status, 404);
  const csv = await a.call('/api/admin/export.csv', { headers: a.admin });
  assert.match(csv.text, /Registration ID/); assert.ok(csv.text.includes(r.json.ref)); assert.match(csv.text, /Aadhaar card/);
  await a.close();
});

test('team login: only the right email and password get in; wrong guesses look identical; logout ends the session', async () => {
  const a = await boot({ login: false });
  const bad1 = await a.call('/api/admin/login', { method: 'POST', body: { email: 'team@example.com', password: 'wrong-password' } });
  const bad2 = await a.call('/api/admin/login', { method: 'POST', body: { email: 'someone@else.com', password: PW } });
  const bad3 = await a.call('/api/admin/login', { method: 'POST', body: {} });
  for (const b of [bad1, bad2, bad3]) { assert.equal(b.status, 401); assert.equal(b.json.error, 'Wrong email or password.'); assert.ok(!b.json.token); }
  const good = await a.call('/api/admin/login', { method: 'POST', body: { email: ' TEAM@example.com ', password: PW } });
  assert.equal(good.status, 200); assert.ok(good.json.token && good.json.token.length >= 40);
  const h = { Authorization: 'Bearer ' + good.json.token };
  assert.equal((await a.call('/api/admin/registrations', { headers: h })).status, 200);
  assert.equal((await a.call('/api/admin/registrations', { headers: { Authorization: 'Bearer ' + PW } })).status, 401, 'the password itself is not a session token');
  assert.equal((await a.call('/api/admin/logout', { method: 'POST', headers: h })).status, 200);
  assert.equal((await a.call('/api/admin/registrations', { headers: h })).status, 401, 'session is gone after logout');
  await a.close();
});

test('team login: lockout after repeated wrong passwords, per connection and across all connections', async () => {
  const a = await boot({ login: false, opts: { limits: { adminMax: 4 } } });
  for (let i = 0; i < 4; i++) assert.equal((await a.call('/api/admin/login', { method: 'POST', body: { email: 'team@example.com', password: 'nope' + i } })).status, 401);
  const locked = await a.call('/api/admin/login', { method: 'POST', body: { email: 'team@example.com', password: PW } });
  assert.equal(locked.status, 429, 'even the right password is refused while locked');
  await a.close();
  const g = await boot({ login: false, opts: { trustProxy: true, limits: { adminMax: 100, adminGlobalMax: 3 } } });
  for (let i = 0; i < 3; i++) await g.call('/api/admin/login', { method: 'POST', headers: { 'X-Forwarded-For': '10.0.0.' + (i + 1) }, body: { email: 'team@example.com', password: 'guess' + i } });
  assert.equal((await g.call('/api/admin/login', { method: 'POST', headers: { 'X-Forwarded-For': '10.0.0.99' }, body: { email: 'team@example.com', password: PW } })).status, 429, 'distributed guessing is stopped too');
  await g.close();
});

test('team login: sessions expire; a hashed password works; login is off when not configured', async () => {
  const clock = { t: 1_000_000 };
  const a = await boot({ login: false, opts: { now: () => clock.t, limits: { sessionMs: 5000 } } });
  const l = await a.call('/api/admin/login', { method: 'POST', body: { email: 'team@example.com', password: PW } });
  const h = { Authorization: 'Bearer ' + l.json.token };
  assert.equal((await a.call('/api/admin/registrations', { headers: h })).status, 200);
  clock.t += 6000;
  assert.equal((await a.call('/api/admin/registrations', { headers: h })).status, 401, 'expired');
  await a.close();
  const { hashPassword } = require('../src/auth');
  const hs = await boot({ login: false, opts: { adminPassword: '', adminPasswordHash: hashPassword('another-pass-9') } });
  assert.equal((await hs.call('/api/admin/login', { method: 'POST', body: { email: 'team@example.com', password: PW } })).status, 401);
  assert.equal((await hs.call('/api/admin/login', { method: 'POST', body: { email: 'team@example.com', password: 'another-pass-9' } })).status, 200);
  await hs.close();
  const off = await boot({ login: false, opts: { adminEmail: '', adminPassword: '' } });
  assert.equal((await off.call('/api/admin/login', { method: 'POST', body: { email: 'team@example.com', password: PW } })).status, 503);
  assert.equal((await off.call('/api/admin/registrations')).status, 503);
  const p = await off.call('/admin');
  assert.equal(p.status, 200); assert.match(p.headers.get('content-security-policy'), /script-src 'nonce-/);
  assert.ok(!p.text.includes(PW), 'the password never appears in the dashboard page');
  await off.close();
});

test('ID photos: stored encrypted, shown only to a signed-in team member, never emailed', async () => {
  const a = await boot();
  const r = await a.call('/api/register', { method: 'POST', body: payload() });
  assert.equal(r.status, 201); await tick();
  const ref = r.json.ref;
  // not in any email
  for (const m of a.transport.sent) { assert.ok(!m.html.includes(FRONT.toString('base64').slice(0, 40)) && !(m.attachments && m.attachments.length), 'no image in email'); }
  const team = a.transport.sent.find((m) => m.to === 'team@example.com');
  assert.match(team.text, /ID document: Aadhaar card: front and back uploaded/);
  // not readable straight from the database
  const rows = a.srv.db.prepare('SELECT side, mime, data FROM id_docs ORDER BY side').all();
  assert.equal(rows.length, 2);
  for (const row of rows) { const d = Buffer.from(row.data); assert.ok(!d.includes(FRONT.subarray(8, 64)) && !d.includes(BACK.subarray(12, 64)), 'ciphertext does not contain the image'); }
  // team can open it; bytes and type match what was uploaded
  const f = await fetch(`http://127.0.0.1:${a.server.address().port}/api/admin/registrations/${ref}/id/front`, { headers: a.admin });
  assert.equal(f.status, 200); assert.equal(f.headers.get('content-type'), 'image/jpeg'); assert.equal(f.headers.get('cache-control'), 'no-store');
  assert.ok(Buffer.from(await f.arrayBuffer()).equals(FRONT));
  const b = await fetch(`http://127.0.0.1:${a.server.address().port}/api/admin/registrations/${ref}/id/back`, { headers: a.admin });
  assert.equal(b.headers.get('content-type'), 'image/png'); assert.ok(Buffer.from(await b.arrayBuffer()).equals(BACK));
  // others cannot
  assert.equal((await a.call(`/api/admin/registrations/${ref}/id/front`)).status, 401);
  assert.equal((await a.call(`/api/admin/registrations/${ref}/id/front`, { headers: { Authorization: 'Bearer nope' } })).status, 401);
  assert.equal((await a.call(`/api/admin/registrations/${ref}/id/side`, { headers: a.admin })).status, 404);
  // the public status lookup reveals nothing about ID
  const s = await a.call('/api/status', { method: 'POST', body: { ref, email: 'asha@example.com' } });
  assert.ok(!JSON.stringify(s.json).toLowerCase().includes('aadhaar'));
  // listing says which photos exist, without the photos
  const l = await a.call('/api/admin/registrations', { headers: a.admin });
  const row = l.json.registrations[0];
  assert.equal(row.idLabel, 'Aadhaar card'); assert.equal(row.idFront, true); assert.equal(row.idBack, true); assert.ok(!l.text.includes('base64'));
  await a.close();
});

test('ID photos: strict checks on type, content, size and consent', async () => {
  const a = await boot({ opts: { limits: { registerMax: 200 } } });
  const reg = (o) => a.call('/api/register', { method: 'POST', body: payload(Object.assign({ email: 'e' + Math.random().toString(36).slice(2) + '@example.com' }, o)) });
  // PAN: back is optional
  assert.equal((await reg({ idType: 'pan', idBack: '' })).status, 201);
  for (const t of ['driving_licence', 'passport', 'aadhaar']) assert.equal((await reg({ idType: t, idBack: '' })).json.fields.idback, 'Upload the back of your ID.', t);
  // text pretending to be an image
  const fake = url(Buffer.from('this is not an image '.repeat(200)), 'image/png');
  assert.ok((await reg({ idFront: fake })).json.fields.idfront);
  // image bytes that are really a script or html
  assert.ok((await reg({ idFront: url(Buffer.from('<script>alert(1)</script>'.repeat(200)), 'image/jpeg') })).json.fields.idfront);
  // wrong declared type, svg, pdf, not a data url
  assert.ok((await reg({ idFront: url(img(JPG), 'image/svg+xml') })).json.fields.idfront);
  assert.ok((await reg({ idFront: url(img('%PDF-'), 'application/pdf') })).json.fields.idfront);
  assert.ok((await reg({ idFront: 'https://evil.example/x.jpg' })).json.fields.idfront);
  assert.ok((await reg({ idFront: 'data:image/jpeg;base64,@@@@' })).json.fields.idfront);
  // too small, too big
  assert.ok((await reg({ idFront: url(Buffer.concat([JPG, Buffer.alloc(100)])) })).json.fields.idfront);
  assert.ok((await reg({ idFront: url(img(JPG, 3 * 1024 * 1024)) })).json.fields.idfront);
  // a front photo that is fine while the back is bad is still refused, and nothing is stored for it
  const before = a.srv.db.prepare('SELECT COUNT(*) n FROM registrations').get().n;
  assert.equal((await reg({ idBack: url(Buffer.from('x'.repeat(5000))) })).status, 400);
  assert.equal(a.srv.db.prepare('SELECT COUNT(*) n FROM registrations').get().n, before);
  // webp is accepted
  assert.equal((await reg({ idFront: url(Buffer.concat([Buffer.from('RIFF'), Buffer.from([1, 2, 3, 4]), Buffer.from('WEBP'), crypto.randomBytes(3000)]), 'image/webp') })).status, 201);
  await a.close();
});

test('ID photos: oversized request is refused, and registration is refused when no encryption key is set', async () => {
  const a = await boot();
  const huge = await fetch(`http://127.0.0.1:${a.server.address().port}/api/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ x: 'a'.repeat(9 * 1024 * 1024) }) });
  assert.equal(huge.status, 413);
  await a.close();
  const n = await boot({ opts: { idKey: null } });
  const r = await n.call('/api/register', { method: 'POST', body: payload() });
  assert.equal(r.status, 503); assert.equal(n.srv.db.prepare('SELECT COUNT(*) n FROM registrations').get().n, 0, 'nothing stored without a key');
  await n.close();
});

test('ID photos: team can delete them, and they are deleted automatically after the party', async () => {
  const clock = { t: Date.parse('2026-12-01T10:00:00+05:30') };
  const a = await boot({ opts: { now: () => clock.t } });
  const r1 = await a.call('/api/register', { method: 'POST', body: payload() });
  const r2 = await a.call('/api/register', { method: 'POST', body: payload({ email: 'second@example.com' }) });
  // manual delete
  const del = await a.call(`/api/admin/registrations/${r1.json.ref}/id/delete`, { method: 'POST', headers: a.admin });
  assert.equal(del.status, 200);
  assert.equal((await a.call(`/api/admin/registrations/${r1.json.ref}/id/front`, { headers: a.admin })).status, 404);
  assert.equal(a.srv.db.prepare('SELECT COUNT(*) n FROM id_docs WHERE reg_id=?').get(r1.json.ref).n, 0);
  assert.equal((await a.call('/api/admin/registrations/SC-NOPE-NOPE/id/delete', { method: 'POST', headers: a.admin })).status, 404);
  assert.equal((await a.call(`/api/admin/registrations/${r2.json.ref}/id/delete`, { method: 'POST' })).status, 401, 'deleting needs sign-in');
  // automatic: not before the retention period ends
  clock.t = Date.parse('2026-12-24T00:00:00+05:30'); // 5 days after the party
  await a.relogin();
  assert.equal(a.srv.purgeExpiredIds(), 0);
  assert.equal((await a.call(`/api/admin/registrations/${r2.json.ref}/id/front`, { headers: a.admin })).status, 200);
  clock.t = Date.parse('2026-12-26T00:00:00+05:30'); // more than 7 days after
  await a.relogin();
  assert.equal(a.srv.purgeExpiredIds(), 1);
  assert.equal((await a.call(`/api/admin/registrations/${r2.json.ref}/id/front`, { headers: a.admin })).status, 404);
  const l = await a.call('/api/admin/registrations', { headers: a.admin });
  assert.equal(l.json.registrations.length, 2, 'registrations themselves are kept');
  assert.ok(l.json.registrations.every((x) => x.idPurged && !x.idFront && !x.idBack));
  await a.close();
});

test('the server can also serve the website: compressed, cached by ETag, not frameable; API-only mode returns 404 at /', async () => {
  const f = path.join(require('node:os').tmpdir(), 'sc-site-' + Date.now() + '.html');
  const html = '<!doctype html><title>Swalpa Chaos</title>' + '<p>party</p>'.repeat(2000);
  fs.writeFileSync(f, html);
  const a = await boot({ opts: { siteFile: f } });
  const base = `http://127.0.0.1:${a.server.address().port}`;
  const plain = await fetch(base + '/', { headers: { 'Accept-Encoding': 'identity' } });
  assert.equal(plain.status, 200); assert.equal(await plain.text(), html); assert.match(plain.headers.get('content-type'), /text\/html/);
  assert.equal(plain.headers.get('x-frame-options'), 'DENY'); assert.equal(plain.headers.get('cache-control'), 'no-cache');
  const gz = await fetch(base + '/', { headers: { 'Accept-Encoding': 'gzip' } });
  assert.equal(gz.headers.get('content-encoding'), 'gzip'); assert.equal(await gz.text(), html);
  const br = await fetch(base + '/index.html', { headers: { 'Accept-Encoding': 'br, gzip' } });
  assert.equal(br.headers.get('content-encoding'), 'br'); assert.equal(await br.text(), html);
  const etag = plain.headers.get('etag');
  assert.equal((await fetch(base + '/', { headers: { 'If-None-Match': etag } })).status, 304);
  const head = await fetch(base + '/', { method: 'HEAD' }); assert.equal(head.status, 200); assert.equal((await head.text()).length, 0);
  assert.equal((await fetch(base + '/../../etc/passwd')).status, 404, 'only the one page is served, never other files');
  assert.equal((await fetch(base + '/server.js')).status, 404);
  assert.match((await fetch(base + '/admin')).headers.get('content-security-policy'), /script-src 'nonce-/, 'dashboard keeps its own strict CSP');
  await a.close();
  const api = await boot();
  assert.equal((await api.call('/')).status, 404);
  await api.close();
  fs.unlinkSync(f);
});

test('CORS: only the allowed website origin is echoed; preflight works', async () => {
  const a = await boot();
  const ok = await a.call('/api/health', { headers: { Origin: 'https://site.example' } });
  assert.equal(ok.headers.get('access-control-allow-origin'), 'https://site.example');
  const no = await a.call('/api/health', { headers: { Origin: 'https://evil.example' } });
  assert.equal(no.headers.get('access-control-allow-origin'), null);
  const pre = await fetch(a.server.address() && `http://127.0.0.1:${a.server.address().port}/api/register`, { method: 'OPTIONS', headers: { Origin: 'https://site.example' } });
  assert.equal(pre.status, 204);
  await a.close();
});

test('HTML in names is escaped in emails; header injection in names is neutralised; malformed JSON rejected', async () => {
  const a = await boot();
  const r = await a.call('/api/register', { method: 'POST', body: payload({ name: '<script>alert(1)</script>\r\nBcc: x@evil.com' }) });
  assert.equal(r.status, 201); await tick();
  const team = a.transport.sent.find((m) => m.to === 'team@example.com');
  assert.ok(!team.html.includes('<script>')); assert.ok(!/[\r\n]/.test(team.subject));
  const bad = await fetch(`http://127.0.0.1:${a.server.address().port}/api/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{oops' });
  assert.equal(bad.status, 400);
  await a.close();
});

test('data survives a restart (file database)', async () => {
  const f = path.join(require('node:os').tmpdir(), 'sc-test-' + Date.now() + '.db');
  const a = await boot({ opts: { db: f } });
  const r = await a.call('/api/register', { method: 'POST', body: payload() });
  await a.close();
  const b = await boot({ opts: { db: f } });
  const s = await b.call('/api/status', { method: 'POST', body: { ref: r.json.ref, email: 'asha@example.com' } });
  assert.equal(s.json.ok, true);
  await b.close();
  for (const x of ['', '-wal', '-shm']) try { fs.unlinkSync(f + x); } catch (_) {}
});
