'use strict';
/**
 * Email outbox. Every email is written to the database first, then sent.
 * A failed send never loses the registration: the email stays queued and is retried
 * with increasing delays, and failures are logged and visible on the team dashboard.
 */
const MAX_ATTEMPTS = 8;
const delayMs = (attempts) => Math.min(60, 2 ** (attempts - 1)) * 60 * 1000; // 1, 2, 4, ... 60 minutes

function createOutbox({ db, transport, from, log = console, now = () => Date.now() }) {
  let busy = false;
  const q = {
    add: db.prepare('INSERT INTO outbox (reg_id, kind, to_addr, subject, html, text, next_attempt_at, created_at) VALUES (?,?,?,?,?,?,?,?)'),
    due: db.prepare("SELECT * FROM outbox WHERE status='pending' AND next_attempt_at<=? ORDER BY id LIMIT 25"),
    sent: db.prepare("UPDATE outbox SET status='sent', sent_at=?, last_error='' WHERE id=?"),
    fail: db.prepare('UPDATE outbox SET status=?, attempts=?, last_error=?, next_attempt_at=? WHERE id=?'),
    get: db.prepare('SELECT * FROM outbox WHERE id=?'),
    reset: db.prepare("UPDATE outbox SET status='pending', attempts=0, next_attempt_at=?, last_error='' WHERE id=? AND status!='sent'")
  };

  function enqueue(regId, kind, to, msg) {
    const t = now();
    const r = q.add.run(regId, kind, to, msg.subject, msg.html, msg.text, t, t);
    return Number(r.lastInsertRowid);
  }

  async function sendOne(row) {
    if (!transport) return; // email not configured yet: leave queued, do not burn attempts
    try {
      await transport.sendMail({ from, to: row.to_addr, subject: row.subject, html: row.html, text: row.text });
      q.sent.run(now(), row.id);
    } catch (e) {
      const attempts = row.attempts + 1;
      const err = String((e && e.message) || e).slice(0, 300);
      const giveUp = attempts >= MAX_ATTEMPTS;
      q.fail.run(giveUp ? 'failed' : 'pending', attempts, err, now() + delayMs(attempts), row.id);
      log.error(JSON.stringify({ level: 'error', event: 'email_failed', outbox_id: row.id, reg_id: row.reg_id, kind: row.kind, attempts, giveUp, error: err }));
    }
  }

  async function processDue() {
    if (busy) return 0;
    busy = true;
    try {
      const rows = q.due.all(now());
      for (const r of rows) await sendOne(r);
      return rows.length;
    } finally { busy = false; }
  }

  async function retryNow(id) {
    const row = q.get.get(id);
    if (!row) return null;
    q.reset.run(now(), id);
    await sendOne(q.get.get(id));
    return q.get.get(id);
  }

  return { enqueue, processDue, retryNow, MAX_ATTEMPTS };
}

module.exports = { createOutbox, MAX_ATTEMPTS };
