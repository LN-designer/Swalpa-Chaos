'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no look-alike characters
function newRegId() {
  const b = crypto.randomBytes(8);
  let s = '';
  for (let i = 0; i < 8; i++) s += ALPHABET[b[i] % ALPHABET.length];
  return 'SC-' + s.slice(0, 4) + '-' + s.slice(4);
}

function openDb(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  db.exec(`
    CREATE TABLE IF NOT EXISTS registrations (
      id TEXT PRIMARY KEY,
      idem_key TEXT UNIQUE,
      event_id TEXT NOT NULL,
      name TEXT NOT NULL,
      age INTEGER NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL,
      food TEXT NOT NULL,
      residency TEXT NOT NULL,
      country TEXT NOT NULL DEFAULT '',
      heard TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      interests TEXT NOT NULL DEFAULT '[]',
      ticket_id TEXT NOT NULL,
      ticket_name TEXT NOT NULL,
      amount INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'received',
      id_type TEXT NOT NULL DEFAULT '',
      id_purged_at INTEGER,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_reg_email ON registrations(event_id, email);
    CREATE INDEX IF NOT EXISTS idx_reg_status ON registrations(status);
    CREATE TABLE IF NOT EXISTS status_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reg_id TEXT NOT NULL REFERENCES registrations(id),
      at INTEGER NOT NULL,
      status TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS outbox (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reg_id TEXT NOT NULL REFERENCES registrations(id),
      kind TEXT NOT NULL,
      to_addr TEXT NOT NULL,
      subject TEXT NOT NULL,
      html TEXT NOT NULL,
      text TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      attempts INTEGER NOT NULL DEFAULT 0,
      last_error TEXT NOT NULL DEFAULT '',
      next_attempt_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      sent_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS idx_outbox_due ON outbox(status, next_attempt_at);
    CREATE TABLE IF NOT EXISTS id_docs (
      reg_id TEXT NOT NULL REFERENCES registrations(id),
      side TEXT NOT NULL CHECK (side IN ('front','back')),
      mime TEXT NOT NULL,
      iv BLOB NOT NULL,
      tag BLOB NOT NULL,
      data BLOB NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (reg_id, side)
    );
    CREATE TABLE IF NOT EXISTS form_submissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kind TEXT NOT NULL,
      event_id TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      payload TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      mail_status TEXT NOT NULL DEFAULT 'pending',
      mail_attempts INTEGER NOT NULL DEFAULT 0,
      mail_next_attempt_at INTEGER NOT NULL,
      mail_error TEXT NOT NULL DEFAULT '',
      mail_sent_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS idx_form_mail_due ON form_submissions(mail_status, mail_next_attempt_at);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_waitlist_unique ON form_submissions(event_id, email) WHERE kind='waitlist';
  `);
  // Upgrade older databases that were created before ID upload existed.
  const cols = db.prepare('PRAGMA table_info(registrations)').all().map((c) => c.name);
  if (!cols.includes('id_type')) db.exec("ALTER TABLE registrations ADD COLUMN id_type TEXT NOT NULL DEFAULT ''");
  if (!cols.includes('id_purged_at')) db.exec('ALTER TABLE registrations ADD COLUMN id_purged_at INTEGER');
  return db;
}

function tx(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const r = fn(); db.exec('COMMIT'); return r; }
  catch (e) { try { db.exec('ROLLBACK'); } catch (_) {} throw e; }
}

module.exports = { openDb, tx, newRegId };
