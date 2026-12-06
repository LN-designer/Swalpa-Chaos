'use strict';
/* Entry point. Reads configuration from environment variables (see .env.example). */
const fs = require('node:fs');
const path = require('node:path');
const nodemailer = require('nodemailer');
const { createApp } = require('./src/server');
const auth = require('./src/auth');
const ids = require('./src/ids');

// Minimal .env loader (no extra dependency). Real environment variables win.
try {
  for (const line of fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (m && !line.trim().startsWith('#') && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
} catch (_) { /* no .env file: fine */ }

const env = process.env;
const events = JSON.parse(fs.readFileSync(path.join(__dirname, 'events.json'), 'utf8')).events;

let transport = null;
if (env.RESEND_API_KEY) {
  transport = {
    sendMail: async ({ from, to, subject, html, text }) => {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from, to, subject, html, text })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || `Resend error ${res.status}`);
      return data;
    }
  };
} else if (env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS) {
  transport = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: Number(env.SMTP_PORT || 587),
    secure: String(env.SMTP_SECURE || 'false') === 'true',
    auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
    connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 20000
  });
}

// Team login: one email and one password.
const adminEmail = (env.ADMIN_EMAIL || '').trim();
const adminPassword = env.ADMIN_PASSWORD || '';
const adminPasswordHash = env.ADMIN_PASSWORD_HASH || '';
if (adminPasswordHash && !auth.isValidHash(adminPasswordHash)) { console.error('ADMIN_PASSWORD_HASH is not valid. Create one with: node scripts/hash-password.js "your password". Refusing to start.'); process.exit(1); }
if (adminPassword && adminPassword.length < 8) { console.error('ADMIN_PASSWORD must be at least 8 characters. Refusing to start.'); process.exit(1); }
if (adminPassword && adminPassword.length < 12) console.warn('NOTE: the team password is short. A longer one (12+ characters) is much safer. Wrong guesses are limited and locked out, but length is your best protection.');
if (!adminEmail || !(adminPassword || adminPasswordHash)) console.warn('WARNING: ADMIN_EMAIL and ADMIN_PASSWORD (or ADMIN_PASSWORD_HASH) are not set. The team dashboard is disabled.');

// ID photos are encrypted with this key. Without it the server will not accept registrations that need an ID.
const idKey = ids.parseKey(env.ID_ENCRYPTION_KEY);
if (env.ID_ENCRYPTION_KEY && !idKey) { console.error('ID_ENCRYPTION_KEY must be 64 hex characters or base64 of 32 bytes. Refusing to start.'); process.exit(1); }
if (!idKey) console.warn('WARNING: ID_ENCRYPTION_KEY is not set. Registrations are refused until it is set (ID photos cannot be stored safely without it).');
const idRetentionDays = Number(env.ID_RETENTION_DAYS || 7);
if (!transport) console.warn('WARNING: Email is not configured. Set RESEND_API_KEY (recommended) or SMTP_HOST+SMTP_USER+SMTP_PASS. Registrations are saved and emails are queued until configured.');
if (!env.INTERNAL_EMAIL) console.warn('WARNING: INTERNAL_EMAIL is not set. Team notification emails will not be queued.');
const siteFile = path.join(__dirname, 'public', 'index.html');
const hasSite = fs.existsSync(siteFile);
if (!env.ALLOWED_ORIGINS && !hasSite) console.warn('WARNING: ALLOWED_ORIGINS is not set. Browsers on your website will be blocked by CORS.');
if (hasSite) console.log('Serving the website from public/index.html (same address as the API, no CORS needed).');

const srv = createApp({
  siteFile,
  db: env.DATABASE_PATH || path.join(__dirname, 'data', 'registrations.db'),
  events, transport,
  from: env.MAIL_FROM || 'Swalpa Chaos <no-reply@localhost>',
  internalTo: env.INTERNAL_EMAIL || '', incidentTo: env.INCIDENT_EMAIL || '',
  adminEmail, adminPassword, adminPasswordHash, idKey, idRetentionDays,
  allowedOrigins: env.ALLOWED_ORIGINS || '',
  trustProxy: env.TRUST_PROXY ? (env.TRUST_PROXY === 'true' ? true : Number(env.TRUST_PROXY) || env.TRUST_PROXY) : false,
  noindex: env.SITE_NOINDEX === 'true'
});

const port = Number(env.PORT || 3000);
const server = srv.app.listen(port, () => console.log(`Swalpa Chaos registration server listening on port ${port}`));

// Retry queue: send anything pending, now and every 30 seconds.
srv.outbox.processDue().catch(() => {});
srv.forms.processDue().catch(() => {});
const t = setInterval(() => { srv.outbox.processDue().catch(() => {}); srv.forms.processDue().catch(() => {}); }, 30000);
// Delete ID photos once the retention period after the party has passed (checked now and hourly).
const tp = setInterval(() => { try { srv.purgeExpiredIds(); } catch (e) { console.error('ID purge failed', e.message); } }, 3600e3);
try { srv.purgeExpiredIds(); } catch (e) { console.error('ID purge failed', e.message); }

function shutdown() { clearInterval(t); clearInterval(tp); server.close(() => { try { srv.close(); } catch (_) {} process.exit(0); }); setTimeout(() => process.exit(0), 5000).unref(); }
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
