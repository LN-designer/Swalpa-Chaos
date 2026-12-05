# Maintenance log

| Date | Environment | Action | Verification |
| --- | --- | --- | --- |
| 2026-12-05 | Local | Audited supplied source and prepared deployment plan. | 23 automated tests passed; local page and health check returned HTTP 200. |
| 2026-12-05 | Local | Added project records and tightened Git exclusions. | Documentation and exclusions reviewed; no deployment. |
| 2026-12-05 | Local | Confirmed event details and terms; built live forms, seat availability, and SEO files. | 28 tests passed; local newsletter and contact submissions worked; mobile, tablet, and desktop contact layouts had no horizontal overflow; production dependency audit found 0 vulnerabilities. |
| 2026-12-05 | Hosting | Created a Render account while investigating backend hosting, then stopped when the user chose a static launch. | No Render service, payment, or DNS change. |
| 2026-12-05 | Local | Switched immediate launch to static hosting at the user's request. | Static build generated; registration and forms are disabled with a visible notice. |
| 2026-12-05 | Hosting | Signed into Netlify Free. GitHub app authorization was cancelled. | Preparing a manual static upload from the private source repository. |
| 2026-12-05 | Netlify | Published the four-file static ZIP to `curious-donut-7dea53` on the Free plan; enabled public access. | Netlify URL returned HTTPS 200. The public event page shows disabled registration and the contact page hides its form and offers email. |
| 2026-12-05 | Hostinger | Changed only `www` CNAME and apex A to Netlify targets; kept the prior values in `DEPLOYMENT.md`. | Hostinger record list and public DNS resolve to Netlify. Custom-domain certificate still provisioning at time of entry. |
| 2026-12-05 | Production | Netlify issued HTTPS certificates, and `www.swalpachaos.com` became primary. | Both domain names validate over HTTPS; apex and HTTP requests redirect to the primary address; public home and event pages load; mobile 390px and tablet 820px layouts have no horizontal overflow; forms remain hidden and event registration controls disabled. |
