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
