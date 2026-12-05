# Changelog

## 2026-12-05 content update

- Replaced all mentions of "veg and non-veg food" with "snacks and beverages" across the site (FAQ, event cards, event detail panel, Good-to-know list, hero ticker).
- Removed the Veg/Non-veg food preference radio and its validator from the registration form.

## 2026-12-05 static launch

- Published a static website on Netlify, preserving the supplied design while disabling registration and forms until backend hosting is ready.
- Connected the Hostinger domain to Netlify; recorded the previous DNS values for rollback.
- Set the first event capacity to the confirmed 40 places and added live availability.
- Connected contact, partner, newsletter, incident, and waitlist forms to persistent storage, email notifications, and the team dashboard.
- Added opt-in for event updates, canonical metadata, `robots.txt`, `sitemap.xml`, and staging no-index settings.
- Added project README, deployment and rollback documentation, maintenance log, and stronger exclusions for local secrets and databases.
- Clarified that the team password must be created and hashed securely, without sharing it in chat.
