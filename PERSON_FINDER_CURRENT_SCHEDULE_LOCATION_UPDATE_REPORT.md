# RÉROOM — Person Finder Current Schedule & Location Update

## What changed

Person Finder search results now show the selected person's current scheduled location directly in the result row, without requiring the user to open the person's detail view first.

Each result shows:
- Current room/facility and building when an active scheduled record exists.
- The schedule date and time range for active records.
- A clear `No current scheduled location` state when there is no active schedule.
- A multiple-active-locations message when more than one record overlaps the current time.

Selecting a person still opens the existing detailed view with the current schedule, previous schedule history allowed by the existing permission rules, and the upcoming seven-day schedule.

## Data and privacy

The feature uses the existing authenticated `/api/person-finder/people` endpoint and its existing schedule data. Current locations are based on active weekly timetable occurrences and APPROVED reservations using the existing Asia/Manila server-time logic. It does not claim to track physical presence, use GPS, or prove attendance. No new database tables or SQL migration are required. Existing role authorization and history permissions are unchanged.

## Additional compatibility fix included

The backend import for `formatMinuteClock` from `shared/teacher-schedules.js` is included. This preserves the already-pushed facility-availability 500 fix (commit `eaaf53f`) so this ZIP does not revert that correction.

## Files changed

- `src/App.jsx` — enriches each Person Finder search result with current location, date, time range, empty state, and overlap indication.
- `src/styles.css` — styles the current-location and current-time details in search results, including responsive wrapping.
- `server/auth-server.js` — retains the `formatMinuteClock` helper import from the facility-availability fix.

## Verification performed

- `node --check server/auth-server.js` — passed.
- `npm test` — 66 passed, 0 failed.
- ZIP archive integrity — checked after packaging.
- `npm run build` — not completed because Vite is not installed in this working environment (`vite: not found`).
- No live Aiven query, authenticated browser/API test, Render deployment, or Vercel deployment was performed.

No database records were changed. No SQL migration is required for this UI update.
