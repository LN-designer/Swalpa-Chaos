# Swalpa Chaos website

This repository contains the Swalpa Chaos website and registration service. The Node.js server serves the single-page frontend, stores registrations and encrypted ID photos in SQLite, sends email through SMTP, and provides the team dashboard.

## Run locally

Requires Node.js 22.13 or later.

```sh
npm ci
npm test
npm start
```

Open `http://localhost:3000`. Registration needs an ID encryption key; email delivery and team login need additional secrets. Copy `.env.example` to `.env` for the full list of settings. Keep `.env`, databases, uploaded IDs, and production secrets out of Git.

## Release status

The project is being prepared for staging. Do not accept real registrations until event details, capacity, live form behavior, privacy text, email delivery, backups, and staging checks have been approved and verified. See [deployment documentation](DEPLOYMENT.md) and [setup details](SETUP.md).

## Project records

- [Deployment and rollback](DEPLOYMENT.md)
- [Changes](CHANGELOG.md)
- [Maintenance log](MAINTENANCE.md)
