'use strict';
const { createLimiter } = require('./limiter');

const emailOk = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) && s.length <= 254;
const clean = (v, max) => String(v == null ? '' : v).trim().slice(0, max + 1);
const requireText = (v, min, max) => v.length >= min && v.length <= max;
const categories = ['Local hosts', 'Villa and private venue owners', 'Corporate guest teams', 'Community collaborators'];
const topics = ['My registration', 'Hosting a party', 'Accessibility', 'Payment and refunds', 'Safety', 'Something else'];

function validate(kind, raw, events) {
  const b = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const email = clean(b.email, 254).toLowerCase();
  const name = clean(b.name, 120);
  const msg = clean(b.msg, 4000);
  if (kind === 'newsletter') return emailOk(email) && b.consent === true ? { email, consent: true } : null;
  if (kind === 'contact') {
    const topic = clean(b.topic, 80);
    return requireText(name, 2, 120) && emailOk(email) && topics.includes(topic) && requireText(msg, 5, 4000) ? { name, email, topic, msg } : null;
  }
  if (kind === 'partner') {
    const cat = clean(b.cat, 80), org = clean(b.org, 160);
    return requireText(name, 2, 120) && emailOk(email) && categories.includes(cat) && org.length <= 160 && requireText(msg, 5, 4000) ? { name, org, email, cat, msg } : null;
  }
  if (kind === 'incident') {
    const what = clean(b.what, 5000), event = clean(b.event, 120), contact = clean(b.contact, 200);
    return requireText(what, 10, 5000) && event.length <= 120 && contact.length <= 200 ? { what, event, contact } : null;
  }
  if (kind === 'waitlist') {
    const eventId = clean(b.eventId, 100), event = events.find((e) => e.id === eventId);
    const dial = clean(b.dial, 8), wa = clean(b.wa, 32).replace(/[\s\-().]/g, '');
    const ticketId = clean(b.ticketId, 50), qty = Number(b.qty);
    if (!event || !event.open || !requireText(name, 2, 120) || !emailOk(email) || !/^\+\d{1,4}$/.test(dial) || !/^\d{6,14}$/.test(wa) || !event.tickets.some((t) => t.id === ticketId) || !Number.isInteger(qty) || qty < 1 || qty > 4 || b.ageConfirmed !== true) return null;
    return { eventId, name, email, dial, wa, ticketId, qty };
  }
  return null;
}

function createForms({ app, db, events, transport, from, internalTo, incidentTo, now = () => Date.now(), log = console }) {
  const limiter = createLimiter({ windowMs: 3600e3, max: 15, message: 'Too many submissions from this connection. Please try again later.', now });
  const q = {
    add: db.prepare('INSERT INTO form_submissions (kind,event_id,email,payload,created_at,mail_next_attempt_at) VALUES (?,?,?,?,?,?)'),
    due: db.prepare("SELECT * FROM form_submissions WHERE mail_status='pending' AND mail_next_attempt_at<=? ORDER BY id LIMIT 25"),
    one: db.prepare('SELECT * FROM form_submissions WHERE id=?'),
    wait: db.prepare("SELECT * FROM form_submissions WHERE kind='waitlist' AND event_id=? AND email=?"),
    position: db.prepare("SELECT COUNT(*) n FROM form_submissions WHERE kind='waitlist' AND event_id=? AND id<=?"),
    sent: db.prepare("UPDATE form_submissions SET mail_status='sent', mail_sent_at=?, mail_error='' WHERE id=?"),
    fail: db.prepare('UPDATE form_submissions SET mail_status=?, mail_attempts=?, mail_error=?, mail_next_attempt_at=? WHERE id=?'),
    reset: db.prepare("UPDATE form_submissions SET mail_status='pending', mail_attempts=0, mail_next_attempt_at=?, mail_error='' WHERE id=? AND mail_status!='sent'"),
    list: db.prepare('SELECT id,kind,event_id,email,payload,created_at,mail_status,mail_attempts,mail_error,mail_sent_at FROM form_submissions ORDER BY id DESC LIMIT 500')
  };
  const recipients = String(internalTo || '').split(',').map((x) => x.trim()).filter(Boolean);
  const incidentRecipients = String(incidentTo || internalTo || '').split(',').map((x) => x.trim()).filter(Boolean);
  let busy = false;

  async function sendOne(row) {
    const to = row.kind === 'incident' ? incidentRecipients : recipients;
    if (!transport || !to.length) return;
    const data = JSON.parse(row.payload);
    const subject = `[Swalpa Chaos] ${row.kind} #${row.id}`;
    const lines = Object.entries(data).map(([k, v]) => `${k}: ${String(v)}`);
    const text = `New ${row.kind} submission #${row.id}\n\n${lines.join('\n')}\n`;
    try {
      await transport.sendMail({ from, to: to.join(','), subject, text });
      q.sent.run(now(), row.id);
    } catch (e) {
      const attempts = row.mail_attempts + 1;
      const status = attempts >= 8 ? 'failed' : 'pending';
      const delay = Math.min(60, 2 ** (attempts - 1)) * 60000;
      q.fail.run(status, attempts, String(e.message || e).slice(0, 300), now() + delay, row.id);
      log.error(JSON.stringify({ level: 'error', event: 'form_email_failed', form_id: row.id, kind: row.kind, attempts }));
    }
  }

  async function processDue() {
    if (busy) return 0;
    busy = true;
    try { const rows = q.due.all(now()); for (const row of rows) await sendOne(row); return rows.length; }
    finally { busy = false; }
  }

  app.post('/api/forms/:kind', limiter, (req, res) => {
    const kind = req.params.kind;
    if (!['newsletter', 'contact', 'partner', 'incident', 'waitlist'].includes(kind)) return res.status(404).json({ ok: false, error: 'Form not found.' });
    if (typeof req.body?.website === 'string' && req.body.website.trim()) return res.status(201).json({ ok: true });
    const data = validate(kind, req.body, events);
    if (!data) return res.status(400).json({ ok: false, error: 'Please check the form and try again.' });
    let row;
    try {
      if (kind === 'waitlist') row = q.wait.get(data.eventId, data.email);
      if (!row) {
        const t = now();
        const r = q.add.run(kind, data.eventId || '', data.email || '', JSON.stringify(data), t, t);
        row = q.one.get(Number(r.lastInsertRowid));
      }
    } catch (e) {
      log.error(JSON.stringify({ level: 'error', event: 'form_save_failed', kind, error: String(e.message || e) }));
      return res.status(500).json({ ok: false, error: 'We could not save this right now. Please try again.' });
    }
    processDue().catch(() => {});
    res.status(201).json({ ok: true, id: row.id, position: kind === 'waitlist' ? q.position.get(data.eventId, row.id).n : undefined });
  });

  function registerAdmin(auth) {
    app.get('/api/admin/forms', auth, (req, res) => res.json({ ok: true, submissions: q.list.all().map((row) => ({ ...row, payload: JSON.parse(row.payload) })) }));
    app.post('/api/admin/forms/:id/retry', auth, async (req, res) => {
      const id = Number(req.params.id), row = Number.isSafeInteger(id) ? q.one.get(id) : null;
      if (!row) return res.status(404).json({ ok: false, error: 'Submission not found.' });
      q.reset.run(now(), id);
      await sendOne(q.one.get(id));
      res.json({ ok: true, status: q.one.get(id).mail_status });
    });
  }
  return { processDue, registerAdmin, stop() { limiter.stop(); } };
}

module.exports = { createForms, validate };
