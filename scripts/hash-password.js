'use strict';
// Usage: node scripts/hash-password.js "your password"
// Prints a value for ADMIN_PASSWORD_HASH, so the password itself never has to sit in .env.
const { hashPassword } = require('../src/auth');
const pw = process.argv[2];
if (!pw || pw.length < 8) { console.error('Usage: node scripts/hash-password.js "a password of at least 8 characters"'); process.exit(1); }
console.log('ADMIN_PASSWORD_HASH=' + hashPassword(pw));
