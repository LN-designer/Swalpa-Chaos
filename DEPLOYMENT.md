# Deployment and rollback

## Static website launch

The current launch uses Netlify Free static hosting at `https://www.swalpachaos.com/`. The private GitHub repository `LN-designer/Swalpa-Chaos` remains the source of truth. Run `npm run build:static` locally and upload the four files in `dist/` as a ZIP to the Netlify app `curious-donut-7dea53`. `netlify.toml` is ready for a later Git-connected deployment; GitHub app authorization was cancelled, so deployment is manual. The build keeps the supplied design and inline assets, disables forms, registration, and booking lookup, and shows the business email. It does not store guest data. The `staging` branch and Netlify's private version preview are used to test before publishing a new production version.

Hostinger DNS is authoritative. Records changed for this launch: `www CNAME curious-donut-7dea53.netlify.app` (TTL 300, formerly `swalpachaos.com`) and `@ A 75.2.60.5` (TTL 300, formerly `2.57.91.91`, TTL 50). TXT and MX records were left intact. Netlify uses `www.swalpachaos.com` as the primary domain and redirects the apex to it. Both names have valid HTTPS certificates, and HTTP redirects to HTTPS. The previous DNS values and Netlify version history provide rollback points. To release an update, test the built ZIP locally and in a private Netlify preview, publish the new version, then check both domain names and HTTPS. A previous version can be republished from Netlify History.

## Planned environments

Use separate staging and production services, databases, and secrets. The current `render.yaml` describes staging only; create production separately after staging passes. A host must support Node.js 22.13+, a persistent writable disk for SQLite, outgoing SMTP, HTTPS, backups, and health checks. Hostinger supplies the domain only; application hosting must be arranged separately.

Keep `main` as the production source and validate proposed changes on `staging` first.

## Staging checks

1. Install from `package-lock.json`, then run `npm test`.
2. Configure synthetic ID images and test-only email recipients. Set `DATABASE_PATH` on a persistent disk and `SITE_NOINDEX=true`. Enter `SMTP_PASS`, `ADMIN_PASSWORD_HASH`, and `ID_ENCRYPTION_KEY` through the host's secret settings, never Git. Keep staging and production encryption keys separate.
3. Check `/api/health`, `/api/events`, registration, email, status lookup, team sign-in, ID viewing and deletion, restart persistence, and all five live forms: contact, partner, newsletter, incident, and waitlist. Confirm the team dashboard shows submissions and email failures.
4. Check desktop, tablet, and mobile layouts and a database backup restore. Record results in `MAINTENANCE.md`.

## Production release

After staging passes, obtain explicit approval for the production deploy, recurring cost, and exact DNS changes. Deploy the tested commit to a separate production service with its own disk and secrets and `SITE_NOINDEX=false`. Confirm health at the temporary host URL before switching Hostinger DNS. Record existing DNS values first. Verify root and `www` names, HTTPS, redirects, registration, email, and monitoring after the change.

## Backup and rollback

Use a SQLite-consistent backup method rather than copying a live database file alone. Encrypt backups, retain the ID encryption key separately, and test a restore. For a code rollback, redeploy the last verified commit and run health and functional checks. For data recovery, pause writes, state the data-loss window, restore a verified backup, and recheck registration and ID access. Log each release and recovery action in `MAINTENANCE.md`.
