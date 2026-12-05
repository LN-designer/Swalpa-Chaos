'use strict';
/** Password hashing for the single team login (scrypt, per-hash random salt). */
const crypto = require('node:crypto');
const PARAMS = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

function hashPassword(plain) {
  const salt = crypto.randomBytes(16);
  const h = crypto.scryptSync(String(plain), salt, 32, PARAMS);
  return `scrypt$${salt.toString('base64')}$${h.toString('base64')}`;
}
function parse(stored) {
  const m = /^scrypt\$([A-Za-z0-9+/=]+)\$([A-Za-z0-9+/=]+)$/.exec(String(stored || ''));
  return m ? { salt: Buffer.from(m[1], 'base64'), hash: Buffer.from(m[2], 'base64') } : null;
}
function isValidHash(stored) { return !!parse(stored); }
function verifyPassword(plain, stored) {
  const p = parse(stored);
  return new Promise((resolve) => {
    if (!p) return resolve(false);
    crypto.scrypt(String(plain), p.salt, p.hash.length, PARAMS, (err, key) => resolve(!err && crypto.timingSafeEqual(key, p.hash)));
  });
}
const digest = (s) => crypto.createHash('sha256').update(String(s)).digest();
const sameText = (a, b) => crypto.timingSafeEqual(digest(a), digest(b));

module.exports = { hashPassword, verifyPassword, isValidHash, sameText };
