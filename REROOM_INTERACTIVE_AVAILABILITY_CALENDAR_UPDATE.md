# RÉROOM Interactive Facility Availability Calendar Update

## Implemented in this revision

- Extended the existing Calendar page; no second calendar or reservation module was added.
- Added authenticated `GET /api/facility-availability?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD` for a maximum 45-day range.
- The backend reads active facilities, active `weekly_room_schedules`, and `PENDING` / `APPROVED` reservations from MySQL. It calculates available intervals inside the existing system reservation window (currently controlled by the existing system settings), and returns only public facility metadata and availability intervals. Reservation owner names, emails, purposes, and private details are not exposed by this endpoint.
- The calendar month indicators are based on all applicable active facilities for each date: available, mixed/partially booked, fully booked, or no applicable schedule / outside the booking period.
- The daily suggestions use actual facility records and existing database image URLs. They show building, building code, floor, facility type, capacity, availability status, and available intervals.
- Added optional preferred start/end time filtering. Matching facilities sort first; all other facilities with at least one available slot remain visible.
- Selecting an available interval opens the existing ReservationModal with facility, date, start time, and end time prefilled. The existing reservation endpoint and approval status workflow remain in use.
- Availability refreshes on month/range changes, when the browser tab regains focus, after the existing application data refreshes, and every 15 seconds. Existing authenticated Server-Sent Events and application polling remain in place.
- Added backend requester checks for one active request per facility per user per date and no overlapping personal reservations across facilities. Adjacent reservations remain valid because the overlap test uses strict inequalities. The same checks run during create, edit, and approval operations; database advisory locks serialize requests by room/date and requester/date.
- No database migration or new environment variable is required. Existing facilities, image URLs, schedules, reservations, users, and notifications are preserved.

## Availability interpretation

The current schema provides weekly recurring room schedule records and the existing system-wide reservation time window. Those weekly entries are treated as occupied recurring periods, consistent with the existing room schedule and reservation validation logic. Available intervals are the remaining time inside the system reservation window after recurring schedule periods and pending/approved reservations are subtracted.

The inspected project does not contain a separate one-time facility-closure / date-specific blackout table. This revision therefore uses the existing facility status, `schedule_configured`, weekly schedule records, and reservations; it does not invent a new closure data model or pretend one-time closure records already exist.

## Files changed

- `src/App.jsx` — interactive calendar, live availability fetching, date indicators, room suggestions, preferred-time filtering, and reservation form prefill.
- `src/styles.css` — calendar suggestion cards, slot controls, filters, status indicators, responsive layout, and dark-mode styles.
- `server/auth-server.js` — database-backed availability endpoint, privacy-limited availability response, strict requester conflict checks, and live events after reservation create/decision/edit/cancel.

## Validation performed

- `node --check server/auth-server.js` — passed.
- Babel parser syntax validation for `src/App.jsx`, `src/SuperAdminConsole.jsx`, and `server/auth-server.js` — passed.
- Production Vite build — not completed in this environment. The ZIP's dependencies were Windows-specific; `npm ci` timed out, and the available Rollup package lacked the Linux optional binary (`@rollup/rollup-linux-x64-gnu`).
- Isolated availability-interval test — passed: recurring schedule 8:00–10:00 AM and pending reservation 1:00–2:00 PM produced the expected remaining available intervals inside the configured operating window.
- Isolated requester-rule tests — passed: same-facility same-day duplicate rejected, overlapping personal reservation rejected, and an exactly consecutive reservation accepted.
- Live database/API integration, role-by-role browser testing, concurrent booking tests, and Vercel/Render deployment testing — not performed because this environment is not connected to the user's Aiven/Render deployment.

## Setup

1. Extract the project ZIP.
2. Copy `.env.example` to `.env` and enter the existing local database and backend configuration values privately.
3. Install dependencies with `npm ci`.
4. Run the backend with `npm run backend` (or `npm run dev` for the existing combined development workflow).
5. Run the frontend with `npm run frontend`.
6. Sign in with an existing account and open the Room Calendar page. The calendar endpoint uses the existing authentication token and existing database tables.

No SQL migration is included or required for this calendar revision.

## Campus schedule calendar and private reservation notes (2026-12-13)

- Extended the existing Room Calendar with Month, Week, and Day views; the original facility availability calendar, preferred-time filters, room recommendations, and reservation prefill remain in place.
- Clicking a Month date opens a selected-day Teacher schedule panel with previous/next-day navigation and Teacher/building/room filters. Week and Day views use the same authenticated schedule feed.
- Added authenticated `GET /api/calendar/schedules` and `GET /api/calendar/schedule-dates`. These return only active PENDING / APPROVED Teacher reservation scheduling fields (plus the signed-in user's own reservations), never account email, password, tokens, or private notes. Rejected and cancelled records are excluded.
- Schedule approval status is separate from the server-calculated Asia/Manila time status (UPCOMING / ONGOING / COMPLETED). An active time window is not proof of physical attendance.
- The daily panel and Week/Day view refresh the selected range every 15 seconds, on tab focus, and when the existing authenticated event stream publishes reservation changes. The panel-specific polling/listener is removed when the panel closes or the view changes. Existing facility availability refresh also runs every 15 seconds.
- Added owner-only private notes on the user's own reservation events. The backend verifies reservation ownership for read, save, and delete operations. Note content is never included in public schedule responses or live-event payloads.
- Added the additive `reservation_personal_notes` table, unique per reservation and owner, with foreign keys to the existing reservations and users tables. No existing records are changed. The table is created idempotently by database initialization; a manual SQL migration is included at `database/migrations/2026-12-13_reservation_personal_notes.sql`.
- Added strict time-overlap helpers for visual room and personal schedule conflict indicators; adjacent reservations are not marked as overlapping. These indicators do not alter reservations or replace backend booking validation.

### Validation for this revision

- `node --check server/auth-server.js` — passed.
- `node --check server/db.js` — passed.
- Babel JSX/module parser for `src/App.jsx`, `server/auth-server.js`, and `server/db.js` — passed.
- `npm test` — 54 passed, 0 failed, including new tests for Manila time-status classification and strict overlap boundaries.
- Vite production build — not completed: the supplied `node_modules` contains Windows binaries but lacks `@rollup/rollup-linux-x64-gnu` in this Linux validation environment. Run `npm ci` and `npm run build` in the local Windows environment before deployment.
- Live Aiven database/API integration, browser role-by-role testing, and mobile visual testing — not performed in this environment.
