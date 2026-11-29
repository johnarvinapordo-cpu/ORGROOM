# RÉROOM update — branding, classroom capacity, and duplicate booking review

## Changes
- Updated user-facing branding from ORGROOM to RÉROOM while retaining technical identifiers, API paths, database names, environment variable names, and legacy static asset paths for compatibility.
- Replaced the icon artwork at the existing `/icons/orgroom.svg` path with the RÉROOM doorway/check mark logo. The asset path remains unchanged so existing references continue to work.
- Reused `reservations.attendees` as the expected student count for Classroom facilities. Classroom requests accept whole numbers from 1 through 55; the backend enforces the limit for creates, edits, and reservation revalidation. Non-classroom facilities retain their configured capacity behavior.
- Existing facilities classified exactly as Classroom are assigned capacity 55 by the included migration. Other facility types are unchanged.
- Updated the existing Computer Laboratory CBS facility (ID 5 in the supplied Aiven export) to Building A, changing only its `building` value. Facility ID, building code, room name, schedules, reservation links, and image are preserved.
- Teacher duplicate detection checks the same authenticated user's PENDING/APPROVED reservations on the same date and uses exact-minute overlap comparisons. A warning is returned before insertion; if the Teacher continues, the new request remains PENDING and stores the conflict snapshot for Admin review.
- Admin approval of a flagged request requires an explicit second confirmation. The backend enforces this requirement. The confirmation path can ignore only that same Teacher's previously reported conflict, matching either the user ID or legacy email ownership when an older reservation has a NULL user_id; other users' room conflicts and weekly schedule conflicts remain blocking.
- Super Admin overrides use the same explicit duplicate-conflict confirmation rule when approving a flagged request.
- Added a concise Admin warning and confirmation dialog with a direct link to review the existing reservation.

## Database migration
Run `migrations/20261129_reroom_capacity_duplicates.sql` once against Aiven `defaultdb` using phpMyAdmin. The migration is idempotent and non-destructive. It adds two nullable/defaulted reservation columns if missing, sets only Classroom capacities to 55, and updates the existing CBS lab building association. It does not add another student-count field because `reservations.attendees` already exists.

The backend also uses its existing `ensureDatabase()` routine to add the two duplicate-review columns on startup if they are missing. Applying the SQL migration first is recommended so you can inspect the SQL result in phpMyAdmin before deploying the backend.

## Local setup
1. Extract the ZIP.
2. Preserve your existing private `.env` file; it is not included in this archive. Keep the existing database credentials and settings.
3. Back up the database, then run the migration above in phpMyAdmin against `defaultdb`.
4. Run `npm ci`.
5. Run `npm run build`.
6. Start MySQL/XAMPP if using the local database, then run `npm run dev`.

## Validation
Backend JavaScript syntax checks, Babel JSX parsing, CSS parsing, asset checks, and focused capacity/overlap rule checks were completed. A Vite production build could not be completed in this Linux packaging environment because the uploaded dependency folder contains only Windows Rollup binaries and is missing `@rollup/rollup-linux-x64-gnu`; run `npm ci` and `npm run build` on the Windows development machine. Live Aiven integration, transactional concurrency tests against the production database, and end-to-end testing with real Teacher/Admin/Super Admin accounts were not performed. Back up the database, apply the included SQL migration, and complete role-based tests in the target environment before deploying.


## 2026-11-29 — Facility image synchronization and Light Mode polish

See `REROOM_IMAGE_UI_UPDATE_REPORT.md` for the exact changes, setup steps, and testing limitations. Facility photos now flow from `facilities.image_url` through global search and reservation APIs into the shared `RoomImage` component. Role selectors are explicitly horizontal. Light Mode logout and login visuals received scoped refinements; Dark Mode and existing role permissions are preserved.
