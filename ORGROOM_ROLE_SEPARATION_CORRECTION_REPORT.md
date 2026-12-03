# ORGROOM — Super Admin / Admin Role Separation

## Source and scope

- Starting source: user-uploaded `ORGROOM-UI-POLISH-FINAL.zip` only.
- No older project archive was used as the source.
- No database schema or existing database records were changed.
- No SQL migration is required.
- No deployment, Git push, or production service changes were performed.

## Implemented corrections

### Super Admin workspace

- Added a distinct `SuperAdminDashboard`; Super Admin no longer renders the regular `AdminDashboard`.
- Added a dedicated `SuperAdminSidebar` with system/facility-focused navigation.
- Added a direct **Schedule Maker** sidebar item and dashboard quick action. It opens the existing weekly-schedule editor inside `SuperAdminConsole`; no duplicate schedule system was created.
- Added direct sidebar entries for Facility Management, System Settings, Audit Logs, Admin & Teacher Accounts, and Reservation Oversight.
- Reservation records open in read-only mode for Super Admin.
- Removed the routine Requests page from Super Admin's allowed navigation, desktop sidebar, mobile navigation, search destinations, notifications, and onboarding guide.

### Regular Admin workspace

- Kept the existing `AdminDashboard` as a distinct operational dashboard with **Reservation Approval and Monitoring** identity.
- Dedicated Admin sidebar now focuses on Teacher Requests, Reservations, Room Availability, Room Calendar, Room Usage Check, Teacher Accounts, Person Finder, and messaging.
- Removed Super Admin-only system/facility controls from the regular Admin sidebar.
- The Admin Requests queue and dashboard pending count are restricted to Teacher reservations.

### Reservation authorization

- Updated shared backend permission logic: only actor role `ADMIN` may make a standard reservation decision, and only when the requester role is `TEACHER`.
- The decision API checks this permission before status/duplicate details and re-checks it after the database row is locked.
- Super Admin attempts through `POST /api/reservations/:id/decision` are rejected with HTTP 403.
- Admin attempts to decide Admin or Super Admin reservations are rejected with HTTP 403.
- New Admin-submitted reservations are system-approved after the existing room, operating-window, capacity, schedule, requester-rule, and conflict validations. This prevents new Admin requests from needing routine Super Admin approval.
- Super Admin-submitted reservations retain system auto-approval after validation.
- The separate audited Super Admin override API remains an exceptional correction endpoint; it is not exposed as a routine action in the Super Admin interface.

### Account roles

- Existing account creation and management helpers were not changed: regular Admin can create/manage Teachers within existing permissions; Super Admin can create/manage Teacher and Admin accounts.
- The supplied source contains no separate account-role request/approval UI, endpoint, or migration/table for Teacher→Admin or Admin→Super Admin role requests. That distinct approval hierarchy cannot be verified or implemented from this archive without inventing a new feature, so it was left untouched.

## Important existing-record limitation

Existing database records were deliberately not rewritten. If the live database already contains old `PENDING` reservations submitted by regular Admin accounts, they remain unchanged. The new standard decision endpoint will not let either role routinely decide those records. The exceptional audited Super Admin override endpoint remains available for a documented correction. New Admin submissions are system-approved after validation.

## Validation performed

- `node --check server/auth-server.js` — passed.
- `node --check shared/role-permissions.js` — passed.
- `node --check test/reservation-rules.test.js` — passed.
- JSX/TS parser check using the environment's TypeScript compiler for `src/App.jsx`, `src/SuperAdminConsole.jsx`, and `src/OnboardingGuide.jsx` — passed with zero parser errors.
- `node --test` — 35 tests passed, 0 failed. Includes explicit tests for Admin-only Teacher reservation decisions and automatic approval classification for Admin/Super Admin reservations.
- ZIP integrity check — passed.

## Not performed / remaining verification

- No live login was performed with actual Super Admin and regular Admin accounts because no test credentials or connected test database were supplied.
- No live HTTP/API integration test was performed against MySQL. Backend authorization is covered by the shared helper used in both pre-lock and post-lock checks, but live 403 responses remain to be confirmed in the local environment.
- No Vite production build or browser visual test was run because this source workspace has no `node_modules` installed. The JSX parser check is not a substitute for a Vite build.
- No genuine dashboard screenshots were captured because the application could not be launched in a browser in this environment.

## Local verification

1. Extract the ZIP into a new working folder (or back up the existing working copy first).
2. Keep the existing `.env` outside the ZIP and point it to a local/test database, not production.
3. In PowerShell, change directory to the extracted `REROOM` folder.
4. Run `npm install` (or `npm ci` if using the included lockfile).
5. Run `npm run dev`.
6. Sign in separately with an authorized `SUPER_ADMIN` account and an authorized `ADMIN` account.
7. Confirm Super Admin opens the System and Facility Management dashboard and can open Schedule Maker from the sidebar.
8. Confirm regular Admin opens Reservation Approval and Monitoring and sees only Teacher requests in the approval queue.
9. Using a local test reservation, verify the API returns 403 for Super Admin standard decision requests and for Admin attempts to decide an Admin reservation.
10. Verify new Admin reservations become `APPROVED` with `SYSTEM_AUTO_APPROVAL` only after the normal validation checks pass.

Do not point local testing at the production Aiven database and do not deploy until the outstanding live checks are completed.
