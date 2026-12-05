# Swalpa Chaos: host everything in one place

**Release note:** This file describes the original single-service setup. Follow `DEPLOYMENT.md` for the current staging-first release process and approval gates. The Render Blueprint now creates staging only. The total base cost for two separate paid Render services was estimated at about $14.50/month on 5 December 2026; check current pricing before purchase.

This one folder is the whole product. One small server serves the website (`/`), saves registrations and ID photos, emails your team and the guest, and runs the password-protected team dashboard (`/admin`). One address, one bill, nothing else to connect. There is no payment code anywhere. Your team shares the payment QR code personally.

## Fastest route: Render (about 20 minutes, about $7.25 a month)

Why Render: Gmail needs outgoing mail on port 465, which Render's paid plan allows (free plans on most hosts block it, and Railway's Hobby plan blocks it too). The paid plan also gives a permanent disk, so registrations survive restarts and updates.

You will create three accounts and type three secrets. Nobody else should ever see them, including me.

### A. Get the three secrets ready (5 minutes)

1. **Gmail App password.** Sign in to swalpachaos@gmail.com. Turn on 2-Step Verification (myaccount.google.com/security). Then open myaccount.google.com/apppasswords, create one named "Swalpa Chaos" and copy the 16 letters.
2. **Team password hash.** On any computer with Node.js 22 installed, open the unzipped folder in a terminal and run `npm install --omit=dev`, then `node scripts/hash-password.js "your-team-password"`. Copy the whole `ADMIN_PASSWORD_HASH=...` value after the equals sign. Do not reuse your Gmail password. A longer password is far safer than an 8-digit number.
   Never share the team password in chat. Create the hash locally or in a secure hosting terminal.
3. **ID photo key.** Run `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` and copy the 64 characters. **Save this in your password manager.** If it is lost, stored ID photos can never be opened again.

### B. Put the folder on GitHub (5 minutes)

1. Create a free account at github.com and a **private** repository named `swalpa-chaos`.
2. Click "Add file", then "Upload files", and drag in everything from inside the unzipped folder (the files and folders, not the zip). Commit.
3. Never upload a file named `.env`. The zip does not contain one.

### C. Create the server on Render (5 minutes)

1. Create an account at render.com and add a card (Starter is $7 a month, the 1 GB disk is about $0.25 a month).
2. Click New, then **Blueprint**, connect your GitHub, choose `swalpa-chaos`. Render reads `render.yaml` and sets everything up (Singapore region, Starter plan, 1 GB disk, your business email as sender and team login).
3. Render asks for three values. Paste in the Gmail App password as `SMTP_PASS`, the hash as `ADMIN_PASSWORD_HASH`, and the key as `ID_ENCRYPTION_KEY`. Click Apply and wait for the first deploy (3 to 5 minutes).

### D. Check it works (5 minutes)

1. Open the address Render shows, like `https://swalpa-chaos.onrender.com`. You should see the website.
2. Register once with your own details and test ID photos. You should get the email at swalpachaos@gmail.com within a minute (check Spam the first time), and a confirmation at the email you used.
3. Open `/admin` on the same address, sign in with swalpachaos@gmail.com and the team password, find the registration, and open "More" to view the ID photos. Delete the test registration's photos when done.
4. Share the onrender.com address, or add your own domain later in Render under Settings, Custom Domains (it handles HTTPS for you).

### Things to know

- **Updates:** when the website or server changes, replace the files in GitHub. Render redeploys by itself. There are a few seconds of downtime during a deploy, because a single server with a disk cannot run two copies at once.
- **Backups:** Render takes a daily snapshot of the disk and keeps it for 7 days. Keep `ID_ENCRYPTION_KEY` safe separately.
- **Costs:** about $7.25 a month in total. Gmail and GitHub are free.
- **Logs:** Render's Logs tab shows the server log, including a line each time a team member views an ID photo.
- **Changing the team password:** make a new hash, paste it into Render under Environment as `ADMIN_PASSWORD_HASH`, and save. The server restarts.
- If the first deploy fails, open the Logs tab and send me the last 20 lines.

## Any other host

The same folder runs anywhere that has Node.js 22.13 or newer, HTTPS, a disk that survives restarts, and outgoing mail on port 465 or 587. A Dockerfile is included. Details follow.

## Manual setup

## What you need

1. A place to run a small Node.js program (version 22.13 or newer), with HTTPS. Registrations and encrypted ID photos live in one file, `data/registrations.db`, so the disk must survive restarts.
2. The business Gmail account `swalpachaos@gmail.com` with 2-Step Verification turned on, so you can create a Google App password (https://myaccount.google.com/apppasswords). No paid service is needed.

## Steps

1. Copy this folder to the server and run `npm install --omit=dev`.
2. Copy `.env.example` to `.env`. The business email is already filled in as the team login, the notification address and the sender. You still need to add:
   - `SMTP_PASS`: the 16-letter Google App password.
   - The team password: run `node scripts/hash-password.js "the password"` and paste the result as `ADMIN_PASSWORD_HASH`. (Or put the password in `ADMIN_PASSWORD`, but the hash keeps the password out of the file.)
   - `ID_ENCRYPTION_KEY`: run `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` and paste the result. Back it up somewhere safe. If it is lost, stored ID photos can no longer be opened.
   - `ALLOWED_ORIGINS`: leave empty when the server also serves the website (the default bundle). Only needed if the website is hosted somewhere else.
   - `TRUST_PROXY=1` if the server sits behind a proxy or hosting platform (most do).
3. Start it with `npm start` and keep it running with your host's process manager (for example systemd or pm2). The server refuses to start if a secret is malformed, and warns about anything missing.
4. The website in `public/index.html` is already switched to live mode and talks to this same server. The copy published on claude.ai stays in demo mode: registrations there stay in the visitor's own browser and ID photos are not stored anywhere. Send people to your server address, not the demo link.

## Team sign-in

- Open `https://your-server/admin`. Enter the team email and password. Only someone who knows both gets in.
- You stay signed in for that browser tab for up to 8 hours, or until you press Sign out.
- After 10 wrong attempts from one connection, or 50 across all connections, sign-in is paused for 15 minutes, even for the right password. This stops people from guessing the password. If the team ever gets locked out, wait 15 minutes.
- The password is never placed on the website, in the zip, or in the dashboard page.
- Because it is one shared login, anyone who knows the password can see every registration and ID photo. Share it only with people who need it, and change it (update the hash and restart) when someone leaves. A longer password is safer than a short one.

## Registrations, emails and ID photos

- Every registration is emailed to `swalpachaos@gmail.com` (subject "New Registration Received | Name | ID") with all the details. Check Spam the first time. The email says which ID type was uploaded but never contains the ID photos.
- In the dashboard, open "More" on a registration to see the ID type and the View front, View back and Delete ID photos buttons. Photos open on screen only, are never cached, and every view is written to the server log.
- Guests upload the front and back of one ID (Aadhaar, PAN, driving licence or passport). The back is optional for PAN. Photos are shrunk in the guest's browser (which also removes camera location data), checked on the server (real JPG, PNG or WebP only, under 2.5 MB each), then encrypted with AES-256-GCM before they are saved. The database file alone cannot be read without `ID_ENCRYPTION_KEY`.
- ID photos are deleted automatically 7 days after the party starts (`ID_RETENTION_DAYS`, event time set by `startsAt` in `events.json`), and your team can delete them earlier at any time. The registration itself is kept.
- Statuses: Registration Received, Customer Contacted, Payment Pending, Payment Received, Booking Confirmed, Cancelled. Change one from the drop-down in the dashboard. When a registration is Booking Confirmed, the guest's status page shows the venue note from `events.json` (`venueNote`).
- Failed emails retry automatically (1, 2, 4 ... up to 60 minutes apart, 8 tries). The dashboard lists any email still waiting, with a Retry button.
- Opening a party for registration, changing prices or age bands: edit `events.json` and restart. `"open": false` shows the party as coming up next and refuses registrations.

## Privacy and legal

ID documents are sensitive personal data. India's Digital Personal Data Protection Act, 2023 expects clear consent, use only for the stated purpose, security, and deletion when no longer needed. The form asks for consent, the privacy page explains it, and the server encrypts and deletes automatically, but please have a lawyer review the privacy policy and terms before launch. Do not copy ID photos out of the server, and do not forward them.

## Back up

Use a SQLite-consistent backup method or stop writes before copying the database and any sidecar files. Keep `ID_ENCRYPTION_KEY` separately. A backup made before a deletion can retain older photos until that backup expires, so keep backups short-lived and test restoration.

## Tests

`npm test` runs 23 automated checks: registration and both emails, server-side pricing by age, validation, duplicates and repeated clicks, coming-up-next parties, spam and rate limits, email failure and retry, status lookup privacy, team login (wrong guesses, lockout, session expiry, hashed password), ID photo checks, encryption at rest, team-only viewing, deletion and automatic deletion, CORS, and data surviving a restart.

## Not included, by design

No payment gateway, no QR code generation, and no payment forms. The contact, partner, newsletter, incident, and waitlist forms now save to SQLite and notify the team by email. Newsletter delivery campaigns and automatic waitlist offers are not included; the team manages those manually.
