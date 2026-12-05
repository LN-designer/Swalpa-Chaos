'use strict';
/** ID photo handling: strict image checks and AES-256-GCM encryption at rest. */
const crypto = require('node:crypto');
const C = require('./constants');

/** Accepts 64 hex characters or base64 of 32 bytes. Returns a Buffer or null. */
function parseKey(v) {
  if (!v) return null;
  const s = String(v).trim();
  if (/^[0-9a-fA-F]{64}$/.test(s)) return Buffer.from(s, 'hex');
  const b = Buffer.from(s, 'base64');
  return b.length === 32 ? b : null;
}

/** Decide the real type from the first bytes. The declared type is never trusted. */
function sniff(b) {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.length > 12 && b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  return null;
}

/** value is a data URL such as "data:image/jpeg;base64,...". Returns { ok, mime, buf } or { ok:false, msg }. */
function decodeImage(value) {
  if (typeof value !== 'string' || !value) return { ok: false, msg: 'Upload a photo.' };
  if (value.length > Math.ceil(C.ID_MAX_BYTES * 4 / 3) + 200) return { ok: false, msg: 'This photo is too large. Please use a smaller one.' };
  const m = /^data:image\/(?:jpeg|jpg|png|webp);base64,/.exec(value);
  if (!m) return { ok: false, msg: 'Please upload a JPG, PNG or WebP photo.' };
  const b64 = value.slice(m[0].length);
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) return { ok: false, msg: 'This photo could not be read. Please try another.' };
  const buf = Buffer.from(b64, 'base64');
  if (buf.length < C.ID_MIN_BYTES) return { ok: false, msg: 'This photo is too small to read. Please upload a clear photo.' };
  if (buf.length > C.ID_MAX_BYTES) return { ok: false, msg: 'This photo is too large. Please use a smaller one.' };
  const mime = sniff(buf);
  if (!mime) return { ok: false, msg: 'Please upload a JPG, PNG or WebP photo.' };
  return { ok: true, mime, buf };
}

const aad = (regId, side) => Buffer.from(`${regId}:${side}`);
function encrypt(key, regId, side, buf) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  c.setAAD(aad(regId, side));
  const data = Buffer.concat([c.update(buf), c.final()]);
  return { iv, tag: c.getAuthTag(), data };
}
function decrypt(key, regId, side, row) {
  const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(row.iv));
  d.setAAD(aad(regId, side));
  d.setAuthTag(Buffer.from(row.tag));
  return Buffer.concat([d.update(Buffer.from(row.data)), d.final()]);
}

module.exports = { parseKey, decodeImage, encrypt, decrypt, sniff };
