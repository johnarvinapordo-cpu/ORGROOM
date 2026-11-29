# RÉROOM — Facility Floor and Landing Typography Update

## Implemented

- Added persistent `floor`, `location_description`, and `schedule_configured` facility metadata. The backend adds these columns automatically when it initializes the database.
- Organized School Building facilities into Ground Floor, Second Floor, Third Floor, and Floor not specified groups in Available Rooms.
- Applied the requested room-to-floor mapping: Rooms 1–6 (Ground Floor), Rooms 7–10 (Second Floor), and Rooms 11–15 (Third Floor). The SQL migration inserts Rooms 12 and 13 only if missing.
- Added Consultation Rooms 1–2 on Ground Floor and 3–4 on Second Floor, inserting only missing names.
- Reused the existing School Building Activity Area record, renamed it Activity Area, and set its location description to Near Canteen. The migration does not insert a second Activity Area.
- Added Pool as a facility record only if no Pool record exists. Its building/location is explicitly marked unspecified; no floor, capacity, or schedule is invented.
- New records are marked `schedule_configured = 0`. The room UI identifies them as not configured and disables booking. The reservation API rejects booking requests until an active weekly schedule is entered. The existing Super Admin weekly-schedule workflow updates this flag as schedules are added, edited, or deactivated.
- Added floor and location-description fields to the existing Super Admin facility editor.
- Updated the landing-page typography while retaining the existing RÉROOM/CMDI copy and authentication flow.

## Database migration

Run `migrations/20261129_reroom_facility_floors_consultations_pool.sql` against the local `orgroom_db` database selected in phpMyAdmin. The migration is additive and re-runnable. It does not delete or recreate existing facilities, schedules, or reservations.

## Validation performed

- `node --check server/db.js` — passed.
- `node --check server/auth-server.js` — passed.
- Frontend production build and browser screenshots — not completed in this environment. Dependency installation did not finish before the execution timeout, so a successful Vite build or live browser preview cannot honestly be claimed.
- SQL migration — provided but not executed against the user's local database. The database contents therefore remain unchanged until the user imports/runs the migration.

## Deployment note

This ZIP contains the updated project source and migration. It has not been pushed to GitHub, deployed to Vercel/Render, or applied to Aiven/local MySQL.
