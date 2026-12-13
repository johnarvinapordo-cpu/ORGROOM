# RÉROOM Person Finder — Room Lookup Removal and Seven-Day Schedule

## Source
Updated from the supplied `REROOM(4).zip`. Existing architecture, authentication, role checks, reservations, and database tables were retained.

## Changes
- Removed the old Person Finder `Find a scheduled location` date/time/building/room lookup interface.
- Removed the Person Finder-only facility filter endpoint and the corresponding frontend state, lookup actions, and obsolete styles.
- Kept name-based account search and the existing authenticated Person Finder routes.
- The selected person now receives three reservation-based groups: previous completed approved reservations for today (only where existing history permissions allow), any current approved reservations, and upcoming approved reservations from today through the next six calendar days.
- The seven-day date range is calculated from the server's current Asia/Manila date; it is not hardcoded.
- Pending, rejected, cancelled, expired, out-of-window, and invalid-time records are excluded from confirmed location results.
- Multiple simultaneous approved reservations are retained and shown rather than arbitrarily selecting one location.
- The detail refresh remains a lightweight authenticated 20-second poll while a person is selected. Existing availability polling and other calendar features were not changed.
- Search results distinguish same-name accounts with their existing account ID and role; email and other private account fields are not returned to the browser.
- Existing privacy rule is preserved: Teachers may see their own earlier-today history; Admin and Super Admin retain existing authorized history visibility. All allowed roles can use the existing Person Finder endpoint.

## Backend and database
- The backend uses parameterized queries and derives the target account from the existing user table and reservation ownership relationship (`user_id`, with the existing legacy email fallback handled only on the server).
- Only APPROVED reservation rows are queried for location display.
- No database migration is required. No SQL was executed against production.
- The separate `weekly_room_schedules.instructor_user_id` mapping is not treated as a reservation and is not used to fabricate a location or reservation. Person Finder location results remain grounded in approved reservation records.

## Modified files
- `src/App.jsx` — replaced the old room-based lookup UI with the name-search, current-location, previous-today, and seven-day schedule view; added non-flickering silent refresh behavior.
- `src/styles.css` — removed obsolete room-lookup filter styling and retained responsive Person Finder styles.
- `server/auth-server.js` — removed the obsolete Person Finder filters endpoint and date/time lookup parameters; bounded detail results to the seven-day Manila date window.
- `shared/person-finder.js` — added the tested seven-day timeline classifier and retained history authorization helper.
- `test/person-finder.test.js` — added tests for the date window, approved-only filtering, current/earlier/upcoming grouping, and history permissions.
- `PERSON_FINDER_PERSON_LOCATION_UPDATE_REPORT.md` — this report.

## Tests
- `node --check server/auth-server.js`: passed.
- JSX syntax parse for `src/App.jsx` using the installed Babel parser: passed.
- `npm test`: 45 tests passed, 0 failed.
- `npm run build`: not completed. The archived `node_modules` is missing the platform-specific optional dependency `@rollup/rollup-linux-x64-gnu`; direct Vite invocation fails for that environment reason. No dependency files were changed to work around it.
- No live database/API/browser role tests were performed. No production deployment was performed.

## Notes
The Person Finder reports scheduled locations based on approved reservation records. It does not verify physical attendance or GPS presence.
