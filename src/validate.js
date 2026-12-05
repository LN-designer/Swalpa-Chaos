'use strict';
const C = require('./constants');
const ids = require('./ids');

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/;
const clean = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const cleanMultiline = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, max);

function ticketForAge(event, age) {
  return event.tickets.find((t) => age >= t.min && age <= t.max) || null;
}
function ageBounds(event) {
  return [Math.min(...event.tickets.map((t) => t.min)), Math.max(...event.tickets.map((t) => t.max))];
}

/** Returns { ok:true, value } or { ok:false, fields:{name:msg}, error:msg }. Never trusts client-side checks. */
function validateRegistration(body, event) {
  const f = {};
  const b = body && typeof body === 'object' ? body : {};
  const name = clean(b.name, 80);
  if (name.length < 2) f.name = 'Enter your full name.';

  const ageRaw = typeof b.age === 'number' ? b.age : /^\d{1,3}$/.test(String(b.age || '').trim()) ? Number(b.age) : NaN;
  const [amin, amax] = ageBounds(event);
  let age = 0;
  if (!Number.isInteger(ageRaw)) f.age = 'Enter your age in numbers.';
  else if (ageRaw < 18) f.age = 'You must be 18 or older to register.';
  else if (ageRaw < amin || ageRaw > amax) f.age = `This party is for ages ${amin} to ${amax}.`;
  else age = ageRaw;

  const email = clean(b.email, 120).toLowerCase();
  if (!EMAIL_RE.test(email)) f.email = 'Enter a valid email address.';

  const dial = clean(b.dial || '+91', 6);
  const digits = String(b.phone || '').replace(/[\s\-().]/g, '');
  if (!/^\+\d{1,4}$/.test(dial)) f.phone = 'Choose a valid country code.';
  else if (!/^\d{6,14}$/.test(digits)) f.phone = 'Enter 6 to 14 digits, without the country code.';

  if (!C.FOOD.includes(b.food)) f.food = 'Choose veg or non-veg.';
  if (!C.RESIDENCY.includes(b.residency)) f.residency = 'Choose one.';
  if (b.ageConfirmed !== true) f.ageok = 'Please confirm your age to continue.';
  if (b.agreed !== true) f.agree = 'Please agree to continue.';

  // ID photos (age and identity check). Field names match the form inputs so errors land on the right field.
  let idType = '', front = null, back = null;
  if (event.requireId) {
    idType = C.ID_TYPES.includes(b.idType) ? b.idType : '';
    if (!idType) f.idtype = 'Choose which ID you will upload.';
    const fr = ids.decodeImage(b.idFront);
    if (!fr.ok) f.idfront = fr.msg; else front = fr;
    if (b.idBack) {
      const bk = ids.decodeImage(b.idBack);
      if (!bk.ok) f.idback = bk.msg; else back = bk;
    } else if (idType && !C.ID_BACK_OPTIONAL.includes(idType)) f.idback = 'Upload the back of your ID.';
    if (b.idConsent !== true) f.idconsent = 'Please agree to continue.';
  }

  const country = clean(b.country, 60);
  const heard = C.HEARD.includes(b.heard) ? b.heard : '';
  const notes = cleanMultiline(b.notes, 500);
  const interests = Array.isArray(b.interests) ? [...new Set(b.interests.filter((i) => C.INTERESTS.includes(i)))].slice(0, 12) : [];

  const key = typeof b.key === 'string' && /^[A-Za-z0-9_-]{8,80}$/.test(b.key) ? b.key : null;

  if (Object.keys(f).length) return { ok: false, fields: f, error: 'Please check the highlighted fields and try again.' };
  const ticket = ticketForAge(event, age);
  return {
    ok: true,
    value: { name, age, email, phone: `${dial} ${digits}`, food: b.food, residency: b.residency, country, heard, notes, interests, key, ticket, idType, front, back }
  };
}

module.exports = { validateRegistration, ticketForAge, ageBounds, clean, EMAIL_RE };
