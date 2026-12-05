'use strict';
const C = require('./constants');

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const inr = (n) => '₹' + Number(n).toLocaleString('en-IN');
const headerSafe = (s) => String(s).replace(/[\r\n]+/g, ' ').trim();
const istStamp = (ms) => new Date(ms).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true }) + ' IST';

function internalEmail(reg, event, idInfo) {
  const rows = [
    ['Registration ID', reg.id],
    ['Registered on', istStamp(reg.created_at)],
    ['Party', event.name + (event.dateText ? ` (${event.dateText})` : '')],
    ['Ticket', reg.ticket_name],
    ['Total payable', inr(reg.amount)],
    ['Full name', reg.name],
    ['Age', reg.age],
    ['Contact number', reg.phone],
    ['Email', reg.email],
    ...(idInfo ? [['ID document', `${C.ID_LABEL[idInfo.type] || idInfo.type}: ${idInfo.back ? 'front and back' : 'front'} uploaded. Open it on the team dashboard (not attached to this email, for privacy).`]] : []),
    ['Visiting or local', C.RESIDENCY_LABEL[reg.residency] || reg.residency],
    ['Country of residence', reg.country || '-'],
    ['Heard about us via', reg.heard || '-'],
    ['Dietary or access notes', reg.notes || '-'],
    ['Interests', JSON.parse(reg.interests || '[]').join(', ') || '-'],
    ['Status', C.STATUS_LABEL[reg.status]]
  ];
  const html = `<!doctype html><html><body style="margin:0;background:#f4f2fb;font-family:Arial,Helvetica,sans-serif;color:#16133F">
<div style="max-width:620px;margin:0 auto;padding:24px">
<div style="background:#16133F;color:#fff;padding:20px 24px;border-radius:14px 14px 0 0"><div style="font-size:12px;letter-spacing:.12em;color:#FFB81C">SWALPA CHAOS</div><div style="font-size:22px;font-weight:700;margin-top:6px">New Registration Received</div></div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fff;border:1px solid #e1def0;border-top:0;border-radius:0 0 14px 14px">
${rows.map((r, i) => `<tr><td style="padding:11px 24px;width:38%;font-size:13px;color:#5d5a82;border-top:${i ? '1px solid #efedf8' : '0'};vertical-align:top">${esc(r[0])}</td><td style="padding:11px 24px;font-size:15px;font-weight:${i < 5 ? 700 : 500};border-top:${i ? '1px solid #efedf8' : '0'};vertical-align:top">${esc(r[1])}</td></tr>`).join('')}
</table>
<p style="font-size:13px;color:#5d5a82;margin:16px 4px 0">Next step: contact the customer, share the payment QR code, then update the status on the team dashboard.</p>
</div></body></html>`;
  const text = 'NEW REGISTRATION RECEIVED\n\n' + rows.map((r) => `${r[0]}: ${r[1]}`).join('\n') + '\n\nNext step: contact the customer, share the payment QR code, then update the status on the team dashboard.\n';
  return { subject: headerSafe(`New Registration Received | ${reg.name} | ${reg.id}`), html, text };
}

function customerEmail(reg, event) {
  const first = reg.name.split(' ')[0];
  const statusUrl = 'https://www.swalpachaos.com/#my-booking';
  const html = `<!doctype html><html><body style="margin:0;background:#f4f2fb;font-family:Arial,Helvetica,sans-serif;color:#16133F">
<div style="max-width:560px;margin:0 auto;padding:24px">
<div style="background:#16133F;color:#fff;padding:20px 24px;border-radius:14px 14px 0 0"><div style="font-size:12px;letter-spacing:.12em;color:#FFB81C">SWALPA CHAOS</div><div style="font-size:22px;font-weight:700;margin-top:6px">Thank you for registering!</div></div>
<div style="background:#fff;border:1px solid #e1def0;border-top:0;border-radius:0 0 14px 14px;padding:24px;font-size:15px;line-height:1.6">
<p style="margin-top:0">Hi ${esc(first)},</p>
<p>We have successfully received your registration details for <b>${esc(event.name)}</b>. Our team will contact you shortly to assist you with the payment process and confirm your booking.</p>
<div style="background:#f4f2fb;border-radius:10px;padding:14px 18px;margin:18px 0"><div style="font-size:12px;color:#5d5a82;letter-spacing:.08em">YOUR REGISTRATION ID</div><div style="font-size:22px;font-weight:700;margin-top:4px;font-family:Consolas,Menlo,monospace">${esc(reg.id)}</div></div>
<p style="margin-bottom:6px"><b>What happens next</b></p>
<ol style="margin-top:0;padding-left:20px"><li>Our team contacts you on ${esc(reg.phone)} or by email.</li><li>They share the payment details and help you complete the payment.</li><li>Once payment is received, we confirm your booking and send the party details.</li></ol>
<p>${esc(reg.ticket_name)}: amount payable ${esc(inr(reg.amount))}.${event.dateText ? ` ${esc(event.dateText)}${event.timeText ? ', ' + esc(event.timeText) : ''}.` : ''}</p>
<div style="text-align:center;margin:28px 0 10px"><a href="${statusUrl}" style="display:inline-block;background:#FFB81C;color:#16133F;text-decoration:none;font-weight:700;font-size:15px;padding:14px 30px;border-radius:999px">Check Status &nbsp;→</a></div>
<p style="text-align:center;color:#5d5a82;font-size:13px;margin:6px 0 0">Use your Registration ID <b>${esc(reg.id)}</b> and this email address to open your status page.</p>
<p style="color:#5d5a82;font-size:13px;margin-top:22px">Your booking is not confirmed until payment is completed and our team confirms it. Keep this Registration ID handy.</p>
</div></div></body></html>`;
  const text = `Thank you for registering!\n\nHi ${first},\n\nWe have successfully received your registration details for ${event.name}. Our team will contact you shortly to assist you with the payment process and confirm your booking.\n\nYour Registration ID: ${reg.id}\n\nWhat happens next:\n1. Our team contacts you on ${reg.phone} or by email.\n2. They share the payment details and help you complete the payment.\n3. Once payment is received, we confirm your booking and send the party details.\n\n${reg.ticket_name}: amount payable ${inr(reg.amount)}.\n\nCheck Status: ${statusUrl}\n(Use your Registration ID ${reg.id} and this email address.)\n\nYour booking is not confirmed until payment is completed and our team confirms it.\n`;
  return { subject: headerSafe(`We received your registration | ${reg.id}`), html, text };
}

module.exports = { internalEmail, customerEmail };
