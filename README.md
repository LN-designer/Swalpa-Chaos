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

The project is being prepared for staging. The event date, 40-seat capacity, prices, and public terms have been confirmed. Do not accept real registrations until email delivery, backups, and staging checks are verified. See [deployment documentation](DEPLOYMENT.md) and [setup details](SETUP.md).

## Project records

- [Deployment and rollback](DEPLOYMENT.md)
- [Changes](CHANGELOG.md)
- [Maintenance log](MAINTENANCE.md)
