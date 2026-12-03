# RÉROOM Major Revision – Facility, Schedule, Approval and Synchronization

## Implemented in this revision

- Added Super Admin-only facility creation.
- Added Super Admin-only facility archive and restore actions using soft-archive columns. Facility rows, related schedules, and reservation history are retained.
- When archiving a facility with pending or approved reservations, the API returns the affected reservation list. The interface requires an explicit second confirmation. Existing reservations are not automatically cancelled.
- Restoring a facility restores its pre-archive status.
- Normal facility and weekly schedule APIs omit archived facilities. Reservation creation and approval validation reject archived facilities.
- Super Admin facility changes and schedule changes are written together with their audit record in database transactions.
- Schedule creation and editing check pending and approved reservations for matching dates, weekdays, and overlapping times. The Super Admin must review and confirm affected reservations; those reservations remain unchanged. Affected account holders receive in-app notifications after the schedule change commits.
- Existing reservation approval logic continues to check the current facility, operating window, recurring room timetable, and reservation overlaps inside the existing reservation lock/transaction workflow.
- Added an authenticated Server-Sent Events endpoint. It broadcasts only change type and facility ID, not private reservation details. The frontend refreshes relevant data silently, reconnects after a disconnect, refreshes when the tab becomes visible, and retains a 10-second polling fallback.
- Existing Admin and Teacher facility/schedule write APIs remain unavailable; Super Admin endpoints enforce role checks on the backend.

## Database migration

`migrations/20261202_super_admin_facility_archiving.sql` adds five nullable/defaulted columns to `facilities` with `ADD COLUMN IF NOT EXISTS`. The backend also adds these columns idempotently in `ensureDatabase()` at startup. No existing table is dropped or recreated.

## Existing functionality reused

- Existing role/session authentication and `requireSuperAdminAuth()`.
- Existing facilities and `weekly_room_schedules` tables.
- Existing reservation validation and reservation locking.
- Existing notifications, audit logs, and reservation decision history.
- Existing Super Admin console and navy visual design.

## Limitations / items requiring live deployment verification

- The current schema supports recurring weekly schedules. It does not contain a verified one-time closure/special-date schedule model, so this revision does not invent a second schedule system for one-off dates.
- Server-Sent Events are process-local on the current single Render service process. The 10-second API polling fallback covers reconnects and missed events. If the backend is later scaled to multiple Render instances, use a shared pub/sub service (for example Redis) so events cross instances.
- Live Aiven/Render multi-account tests cannot be performed from this local source-editing environment. Verify the migration, roles, notifications, SSE behavior, and all listed workflows in staging before production deployment.
- Frontend production build could not be completed in this environment because the uploaded ZIP's `node_modules` contains platform-specific optional binaries for Windows, while this environment is Linux; dependency installation timed out. Backend JavaScript syntax checks passed. Run `npm ci` and `npm run build` in the deployment/local Windows environment before deploying.

## Deployment

1. Back up the Aiven database.
2. Deploy the updated backend and frontend together.
3. The backend runs the additive column checks automatically during startup. Alternatively, apply the SQL migration before deployment.
4. Confirm Render health and database connection.
5. Sign in as Super Admin and test create/edit/archive/restore and weekly schedule changes.
6. Keep a separate Admin or Teacher browser session open and verify facility/schedule updates arrive without a manual reload.
7. Test unauthorized API calls with Admin and Teacher sessions; they must receive HTTP 403.
8. Do not deploy to production until the frontend build and staging workflow checks pass.
