# Deployment and rollback

## Static website launch

The immediate launch uses Netlify's free static hosting. The private GitHub repository remains the source of truth. Run `npm run build:static` locally and upload the contents of `dist/` as a ZIP to Netlify. `netlify.toml` is ready for future Git-connected deployments, but GitHub app authorization was cancelled, so the current deployment is manual. The build keeps the supplied page design and inline assets, disables forms, registration, and booking lookup, and shows a clear notice with the business email. It does not store guest data. Check the Netlify URL before attaching `www.swalpachaos.com` and changing Hostinger DNS. Preserve existing DNS records for rollback. A previous Netlify deploy can be republished to roll back the static page. Hosting the future backend requires the separate process below.

## Planned environments

Use separate staging and production services, databases, and secrets. The current `render.yaml` describes staging only; create production separately after staging passes. A host must support Node.js 22.13+, a persistent writable disk for SQLite, outgoing SMTP, HTTPS, backups, and health checks. Hostinger supplies the domain only; application hosting must be arranged separately.

No production deploy or DNS change is approved yet. Keep `main` as the production source and validate a proposed change on staging first.

## Staging checks

1. Install from `package-lock.json`, then run `npm test`.
2. Configure synthetic ID images and test-only email recipients. Set `DATABASE_PATH` on a persistent disk and `SITE_NOINDEX=true`. Enter `SMTP_PASS`, `ADMIN_PASSWORD_HASH`, and `ID_ENCRYPTION_KEY` through the host's secret settings, never Git. Keep staging and production encryption keys separate.
3. Check `/api/health`, `/api/events`, registration, email, status lookup, team sign-in, ID viewing and deletion, restart persistence, and all five live forms: contact, partner, newsletter, incident, and waitlist. Confirm the team dashboard shows submissions and email failures.
4. Check desktop, tablet, and mobile layouts and a database backup restore. Record results in `MAINTENANCE.md`.

## Production release

After staging passes, obtain explicit approval for the production deploy, recurring cost, and exact DNS changes. Deploy the tested commit to a separate production service with its own disk and secrets and `SITE_NOINDEX=false`. Confirm health at the temporary host URL before switching Hostinger DNS. Record existing DNS values first. Verify root and `www` names, HTTPS, redirects, registration, email, and monitoring after the change.

## Backup and rollback

Use a SQLite-consistent backup method rather than copying a live database file alone. Encrypt backups, retain the ID encryption key separately, and test a restore. For a code rollback, redeploy the last verified commit and run health and functional checks. For data recovery, pause writes, state the data-loss window, restore a verified backup, and recheck registration and ID access. Log each release and recovery action in `MAINTENANCE.md`.
