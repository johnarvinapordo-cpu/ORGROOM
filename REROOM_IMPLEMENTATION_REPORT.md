# RÉROOM — December 13, 2026 Feature Integration Report

CARD-MRI Development Institute, Inc. — RÉROOM Facility Reservation Platform

## Source revisions used

This package is based on the supplied `REROOM-INTERACTIVE-CAMPUS-CALENDAR-UPDATED.zip` revision because it contains the interactive Month/Week/Day calendar, reservation personal notes, persisted room-usage sessions, and the existing live-event bridge. The newer `REROOM-PERSON-FINDER-SEVEN-DAY-UPDATED.zip` Person Finder implementation was reconciled into that base and extended to use recurring weekly timetable records. The prior audit did not produce a separate audited ZIP artifact.

No production deployment, live database migration, user-account update, schedule-row update, or reservation-row update was performed.

## Implemented and integrated

1. **Campus schedule calendar:** Month, Week, and Day views use the same authenticated schedule API. Month dates are clickable and open the selected-day panel. The feed now combines active `weekly_room_schedules` recurring Teacher timetable occurrences with existing PENDING and APPROVED Teacher reservations and the signed-in user's own reservations. REJECTED and CANCELLED reservations are excluded. Recurring classes are labelled separately from reservation approval statuses.
2. **Teacher schedule visibility:** authenticated Teacher, Admin, and Super Admin users can view scheduling information. Responses contain schedule fields only and omit email addresses, tokens, password fields, internal account-link IDs, and private notes.
3. **Private personal notes:** the calendar's existing GET/PUT/DELETE personal-note endpoints are preserved. Each endpoint checks the authenticated reservation owner on the server. Notes are stored separately and are not included in public schedule/person search responses.
4. **Calendar filters:** Teacher, building, and room filters combine using AND logic in Week, Day, and the selected-day panel in Month. When Month filters are active, date event counts are recalculated from matching schedule records. Changing filters does not navigate away, reset the selected date, or change the calendar view.
5. **Panel-scoped refresh:** Week and Day load a snapshot on entry. The Month selected-day panel refreshes every 15 seconds and on existing authenticated system-change events, only while that panel is open. Closing it stops the timer and listener. The existing authenticated event stream and browser event bridge are reused; no second real-time service was introduced.
6. **Schedule-only Teachers:** Person Finder now searches active timetable instructor labels, groups repeated rows by normalized name, and includes Teachers without RÉROOM accounts. Search is partial and case-insensitive. Timetable names with expired term dates remain discoverable as historical directory entries, but the occurrence expander will not show them as current or upcoming schedules outside their real term dates. No account is created.
7. **Find Person timeline:** account holders and schedule-only Teachers can see current, previous, and upcoming schedule locations from real weekly timetable rows and applicable approved reservations. The previous window covers the last seven calendar days including today; the upcoming window covers seven calendar dates including today. When there is no current schedule, the UI says: “No scheduled location at this time.” The UI explicitly says schedules do not establish physical presence.
8. **Ryan account compatibility:** the backend now reads the optional `weekly_room_schedules.instructor_user_id` relationship when present and uses it to associate schedule rows with the existing account. It falls back to exact normalized-name matching only when a direct link is absent; it does not alter names, roles, credentials, verification, active state, or create accounts. The earlier database result shared in the project discussion reported 25 schedule rows already linked to existing user ID 12. That count was not independently re-queried during this offline package task. The included migration has read-only verification queries and deliberately does not guess or automatically link instructor labels.
9. **Room-use timer:** the Calendar revision's actual-start/actual-end session implementation is preserved. Starting requires an explicit user/Admin action during an approved reservation window. It persists server timestamps and actor attribution; legacy `checked_at` is not converted into a fabricated actual start.
10. **Existing reservation and availability rules:** the existing reservation overlap, duplicate booking, capacity, role approval, notifications, and facility availability code were preserved. The new schedule feed does not alter the source reservation records.

## Files changed or added in this integration

### Modified

- `src/App.jsx` — Person Finder integration, combined recurring timetable/reservation display, Month filter counts, daily-panel-only live refresh, and schedule-only Teacher detail UI.
- `src/styles.css` — recurring-class and schedule detail presentation while retaining the existing responsive/light/dark styles.
- `server/auth-server.js` — recurring timetable schedule feed, instructor directory search, Person Finder timetable endpoints, minimized public schedule responses, and existing private-note/usage endpoints retained.

### Added

- `shared/teacher-schedules.js` — normalization, grouping, weekday occurrence expansion, time formatting, and timeline classification helpers.
- `test/teacher-schedules.test.js` — tests for name normalization, grouping, term-date/weekday expansion, and current/previous/upcoming boundaries.
- `database/migrations/2026-12-13_complete_schedule_calendar_person_finder.sql` — additive, guarded migration plus read-only verification queries.
- `REROOM_IMPLEMENTATION_REPORT.md` — this implementation and verification report.

### Preserved from the Calendar revision

- `server/db.js` — already creates the room usage and personal-notes tables with `CREATE TABLE IF NOT EXISTS` and idempotently adds actual-use timestamp/actor columns.
- `shared/campus-calendar.js`, `shared/room-usage.js`, the calendar UI, usage UI, notifications, event bridge, existing tests, app configuration, and other project files.

## Database migration and Ryan verification

The live Aiven schema was not accessible from this offline source-package environment. Therefore the package does not claim that the live schema has been freshly inspected. The new migration first checks for the instructor link column/index/foreign key, adds missing room-use timestamp/actor columns without modifying legacy `checked_at`, ensures the `room_usage_checks` and `reservation_personal_notes` tables exist, and reports schema/link verification data. Foreign-key additions are skipped if orphaned user references are found rather than forcing a potentially destructive or failing association.

**Before running SQL:** make a backup of the existing database. In phpMyAdmin, select the existing RÉROOM database, open the SQL tab, paste the entire contents of `database/migrations/2026-12-13_complete_schedule_calendar_person_finder.sql`, and execute it. This is a schema migration only; it does not seed or rewrite production timetable, reservation, or user data.

Afterward, review the result sets for the new columns/index, foreign keys, `reservation_personal_notes` table, and the Ryan account query. Confirm that user ID `12` is still `ryanalexis.lapitan@cmdi.edu.ph` and review the listed `instructor` labels / linked row count. If the link count is zero or labels are unfamiliar, do not bulk-link by a guessed name; verify the exact rows against the school's timetable first. No UPDATE statement is included for Ryan because the prior reported 25-row association must be verified against the live result before any correction is considered.

Use the new comprehensive migration as the single migration for these additions. Do not separately run the older one-shot `2026-12-12_actual_room_usage_sessions.sql` after it; that historical file contains unconditional `ALTER TABLE` statements and is not idempotent.

## Tests actually executed

- `npm test`: **58 passed, 0 failed** (54 existing tests plus 4 new teacher-schedule tests).
- `node --check server/auth-server.js`: passed.
- Babel JSX parse: passed for `src/App.jsx`, `src/main.jsx`, `src/SuperAdminConsole.jsx`, and `src/DashboardAnalytics.jsx`.
- Unit coverage includes existing reservation overlap/approval/capacity rules, calendar occupancy and pending/approved status distinction, usage session time-window behavior, plus the new teacher schedule tests.

## Tests not completed / limitations

- `npm run build` could not complete in this Linux environment. The uploaded `node_modules` contains Windows-native Rollup and esbuild optional packages only; the Linux Rollup binary `@rollup/rollup-linux-x64-gnu` is missing. This is an environment/platform dependency limitation, not a successful production-build result. The JSX parser and backend syntax checks did pass.
- No live Aiven/MySQL connection was available; the migration was not executed.
- No real authenticated API integration tests, cross-user personal-note attack tests, browser interaction tests, visual mobile/device tests, or Render/Vercel deployment checks were run.
- Ryan's live account and instructor mapping were not re-queried; the 25 linked rows are a previously reported project result and must be confirmed by the included SQL query.

The project has not been deployed. Apply the migration manually after backing up the existing database, then install dependencies on the deployment/development platform and run the application-level smoke tests before release.
