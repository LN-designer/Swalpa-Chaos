'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createApp } = require('../src/server');

const events = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'events.json'), 'utf8')).events;
const quiet = { info() {}, warn() {}, error() {} };

async function boot() {
  const transport = { sent: [], fail: false, async sendMail(mail) { if (this.fail) throw new Error('SMTP down'); this.sent.push(mail); } };
  const app = createApp({ events, transport, internalTo: 'team@example.com', incidentTo: 'safety@example.com', adminEmail: 'team@example.com', adminPassword: 'safe-test-password', log: quiet });
  const server = await new Promise((resolve) => { const s = app.app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  async function call(route, body, token) {
    const r = await fetch(base + route, { method: body === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { status: r.status, data: await r.json() };
  }
  const login = await call('/api/admin/login', { email: 'team@example.com', password: 'safe-test-password' });
  return { app, transport, call, token: login.data.token, close: () => new Promise((resolve) => server.close(() => { app.close(); resolve(); })) };
}

test('live forms persist, notify the right inbox, and stay behind admin auth', async () => {
  const a = await boot();
  const cases = [
    ['newsletter', { email: 'Guest@Example.com', consent: true }],
    ['contact', { name: 'Asha Rao', email: 'asha@example.com', topic: 'Accessibility', msg: 'Is there step-free access?' }],
    ['partner', { name: 'Sam', email: 'sam@example.com', cat: 'Local hosts', org: 'Home', msg: 'I can host an event.' }],
    ['incident', { what: 'A host needs to follow up about an incident.', event: 'Strangers Chaotic Meet', contact: '' }]
  ];
  for (const [kind, body] of cases) assert.equal((await a.call('/api/forms/' + kind, body)).status, 201, kind);
  await a.app.forms.processDue();
  assert.equal((await a.call('/api/admin/forms')).status, 401);
  const list = await a.call('/api/admin/forms', undefined, a.token);
  assert.equal(list.data.submissions.length, 4);
  assert.equal(list.data.submissions.find((x) => x.kind === 'newsletter').email, 'guest@example.com');
  assert.ok(a.transport.sent.some((x) => x.to === 'safety@example.com' && x.subject.includes('incident')));
  assert.ok(a.transport.sent.some((x) => x.to === 'team@example.com' && x.subject.includes('contact')));
  await a.close();
});

test('waitlist position is persistent and duplicate emails do not take extra places', async () => {
  const a = await boot();
  const body = { eventId: 'strangers-chaotic-meet', name: 'Asha Rao', email: 'asha@example.com', dial: '+91', wa: '9876543210', ticketId: 'a22', qty: 1, ageConfirmed: true };
  assert.equal((await a.call('/api/forms/waitlist', body)).data.position, 1);
  assert.equal((await a.call('/api/forms/waitlist', body)).data.position, 1);
  assert.equal((await a.call('/api/forms/waitlist', { ...body, email: 'second@example.com' })).data.position, 2);
  assert.equal((await a.call('/api/admin/forms', undefined, a.token)).data.submissions.length, 2);
  assert.equal((await a.call('/api/forms/waitlist', { ...body, ageConfirmed: false })).status, 400);
  await a.close();
});

test('failed form email remains stored and can be retried', async () => {
  const a = await boot(); a.transport.fail = true;
  const saved = await a.call('/api/forms/contact', { name: 'Asha', email: 'asha@example.com', topic: 'Safety', msg: 'Please contact me.' });
  assert.equal(saved.status, 201);
  await a.app.forms.processDue();
  let row = (await a.call('/api/admin/forms', undefined, a.token)).data.submissions[0];
  assert.equal(row.mail_status, 'pending'); assert.equal(row.mail_attempts, 1);
  a.transport.fail = false;
  const retried = await a.call('/api/admin/forms/' + row.id + '/retry', {} , a.token);
  assert.equal(retried.data.status, 'sent');
  assert.equal(a.transport.sent.length, 1);
  await a.close();
});

test('public page script parses after live form wiring', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
  const scripts = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map((m) => m[1]).filter(Boolean);
  assert.ok(scripts.length);
  for (const script of scripts) new vm.Script(script);
  assert.equal(events[0].capacity, 40);
});
