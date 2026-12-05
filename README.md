# Swalpa Chaos website

This repository contains the Swalpa Chaos website and registration service. The Node.js server serves the single-page frontend, stores registrations, waitlist entries, enquiries, incident reports, newsletter signups, and encrypted ID photos in SQLite, sends team notifications through SMTP, and provides the team dashboard.

## Run locally

Requires Node.js 22.13 or later.

```sh
npm ci
npm test
npm start
```

Open `http://localhost:3000`. Registration needs an ID encryption key; email delivery and team login need additional secrets. Copy `.env.example` to `.env` for the full list of settings. Keep `.env`, databases, uploaded IDs, and production secrets out of Git.

## Release status

The static website is published on Netlify for `www.swalpachaos.com`. It keeps the supplied design and assets but clearly says online registration and forms are not open yet. Run `npm run build:static` to create `dist/`. The backend is still available for a later launch after staging, email delivery, and backups are verified. See [deployment documentation](DEPLOYMENT.md) and [setup details](SETUP.md).

## Project records

- [Deployment and rollback](DEPLOYMENT.md)
- [Changes](CHANGELOG.md)
- [Maintenance log](MAINTENANCE.md)
