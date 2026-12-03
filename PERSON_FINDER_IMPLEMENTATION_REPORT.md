# ORGROOM Person Finder — Implementation Report

## Starting project

Implemented on top of `ORGROOM-CRITICAL-IMPROVEMENTS-UPDATED(1).zip` (uploaded December 2, 2026). Existing authentication, database, reservation workflows, facility records, and account hierarchy were retained.

## Implemented

- Added a Person Finder entry to teacher and administrator desktop sidebars and to the compact mobile navigation.
- Added name search against active records in the existing `users` table (case-insensitive substring search; first, last, full, and partial names are supported by the same query).
- Added authenticated personnel detail and search endpoints. Responses contain only the person's ID, name, role, and approved reservation location details; email is used only internally to resolve legacy reservations without `user_id`.
- Added Earlier / Now / Later classification using existing approved `reservations` joined to `facilities` and the existing `Asia/Manila` time helpers.
- Pending, rejected, cancelled, and expired records are excluded. Overlapping approved reservations are all shown with an explicit ambiguity warning; no arbitrary location is selected.
- Added date/time lookup with optional building and room text filters.
- Enforced history permissions server-side: Admin and Super Admin can view authorized history; Teachers can view their own earlier history and only current/upcoming schedules for other personnel. A Teacher's past-date/time lookup for another person returns HTTP 403.
- Added 20-second authenticated polling for selected-person data refresh. Existing SSE was not modified because the browser EventSource API cannot attach ORGROOM's required Authorization header.
- Added responsive light/dark styling consistent with the existing ORGROOM variables and components.
- Uses initials avatars because the inspected user profile schema did not expose a profile-image field.

## Files changed

- `server/auth-server.js`
- `src/App.jsx`
- `src/styles.css`
- `shared/person-finder.js` (new pure classification and permission helpers)
- `test/person-finder.test.js` (new tests)
- `PERSON_FINDER_IMPLEMENTATION_REPORT.md` (this report)

## APIs added

- `GET /api/person-finder/people?q=<name>` — authenticated active-person search, capped at 30 results.
- `GET /api/person-finder/people/:id?date=YYYY-MM-DD&time=HH:mm&building=<text>&room=<text>` — authenticated timeline and optional date/time lookup.

Both endpoints use parameterized SQL and no-store response headers. The detail endpoint returns only approved reservation records. No password, email, purpose, attendee, session, or account-authentication fields are returned to the client.

## Database

**No database migration required.** Existing `users`, `reservations`, and `facilities` tables are reused. No new table or external service was introduced.

## Tests and verification actually executed

- `node --check server/auth-server.js` — passed.
- TypeScript transpile syntax check of `src/App.jsx` with React JSX enabled — passed.
- `npm test` — 30 tests passed, 0 failed (24 existing tests plus 6 Person Finder helper tests).
- ZIP integrity check (`unzip -t`) — passed for the original source archive before modification; final archive integrity is checked during packaging.

## Not verified / limitations

- `npm run build` could not run because Vite was not installed in the extracted workspace. `npm ci --ignore-scripts --no-audit --no-fund` timed out, so no successful production frontend build is claimed.
- No live database credentials were supplied for this run. The new SQL endpoints were not exercised against Aiven or a local MySQL instance.
- No authenticated browser session was available; desktop/mobile and light/dark visual behavior was not browser-tested. No screenshots are represented as real application captures.
- Existing reservation tests and the new pure helper tests passed, but a full regression run against a live database was not possible.

## Local run instructions

1. Extract the ZIP.
2. Open a terminal in the `REROOM` folder.
3. Run `npm ci` and wait for it to complete successfully.
4. Configure the existing `.env` values using `.env.example` as the reference. Do not commit secrets.
5. Run `npm run dev` for the existing combined local development setup.
6. Alternatively, run `npm run backend` and `npm run frontend` in separate terminals if that is your established workflow.
7. Sign in with an existing account. Open **Person Finder** in the sidebar, search for an active account, and select it.

No deployment was performed and no production database was modified.
