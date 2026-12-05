'use strict';
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const out = path.join(root, 'dist');
let html = fs.readFileSync(path.join(root, 'public', 'index.html'), 'utf8');
function once(before, after) {
  if (!html.includes(before) || html.indexOf(before) !== html.lastIndexOf(before)) throw new Error(`Static build marker missing or repeated: ${before.slice(0, 50)}`);
  html = html.replace(before, after);
}

once("apiUrl:'same'", "apiUrl:''");
once('function ctaFor(ev,full){', 'function ctaFor(ev,full){return `<span class="btn btn-o is-off${full?\'\':\' sm\'}" aria-disabled="true">Registration opens soon</span>`;');
once('function pBook(id){', 'function pBook(id){return {title:"Registration opens soon | Swalpa Chaos",html:`<section class="sec light tight"><div class="wrap"><div class="soon"><h1 class="h2">Registration opens soon.</h1><p class="lead muted">Online registration is not open yet. Email swalpachaos@gmail.com for updates.</p><a class="btn btn-o" href="#events">Back to events</a></div></div></section>`};');
once('function openWaitlist(id){', 'function openWaitlist(id){toast("The waitlist is not open online yet. Email swalpachaos@gmail.com for updates.");return;');
once('function pMyBooking(){', 'function pMyBooking(){return {title:"My dashboard | Swalpa Chaos",html:`<section class="sec light tight"><div class="wrap"><div class="soon"><h1 class="h2">Online registration opens soon.</h1><p class="lead muted">There are no online bookings to look up yet.</p></div></div></section>`};');
once('<main id="view" tabindex="-1"></main>', '<div class="static-banner" role="status">Online registration and forms are not open yet. For questions or event updates, email <a href="mailto:swalpachaos@gmail.com">swalpachaos@gmail.com</a>.</div><main id="view" tabindex="-1"></main>');
once('</style>', '.static-banner{background:#FFB81C;color:#16133F;padding:12px 20px;text-align:center;font-weight:700}.static-banner a{color:inherit;text-decoration:underline}form[data-form="news"],form[data-form="contact"],form[data-form="partner"],form[data-form="incident"],form[data-form="wait"],form[data-form="lookup"],a[href="#admin"],a[href="#my-booking"]{display:none!important}\n</style>');
once("document.addEventListener('submit',async e=>{", "document.addEventListener('submit',e=>{e.preventDefault();e.stopImmediatePropagation()},true);\ndocument.addEventListener('submit',async e=>{");
html = html.replaceAll('Register now and our team will contact you with the payment details.', 'Online registration opens soon. Email us for updates.');
html = html.replaceAll('Open the party and tap Register Now. Fill in your details and you will get a Registration ID straight away.', 'Online registration is not open yet. Email us for updates.');
html = html.replaceAll('Tell any host in person, or use the form below.', 'Tell any host in person, or email our team.');
html = html.replaceAll('use this form or email us', 'email us');
html = html.replaceAll("['01','Register Now','Pick the party and fill in the registration form on this website. There is no payment on the website.']", "['01','Registration opens soon','Online registration is not open yet. Email us for event updates.']");
html = html.replaceAll('You can also check your status on your dashboard.', 'Online status checks will be available when registration opens.');
html = html.replaceAll('Our team arranges payment after you register.', 'Online registration opens soon.');
html = html.replaceAll('We use essential storage to run bookings.', 'We use essential storage to remember your cookie choice.');
html = html.replaceAll('Essential storage keeps bookings working.', 'Essential storage remembers your cookie choice.');

fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'index.html'), html);
for (const file of ['robots.txt', 'sitemap.xml']) fs.copyFileSync(path.join(root, 'public', file), path.join(out, file));
fs.writeFileSync(path.join(out, '_headers'), '/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n  X-Frame-Options: DENY\n');
console.log(`Static site written to ${out}`);
