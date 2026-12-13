# RÉROOM — Facility Reservation Platform

This is the existing RÉROOM facility-reservation project, preserving its current authentication, reservations, schedules, messages, notifications, user roles, and system settings.

## Included
- RÉROOM React/Vite frontend
- Node/Express authentication and reservation backend
- MySQL/MariaDB schema migrations in `migrations/`
- Existing users, reservation history, and email-verification infrastructure retained
- Database-backed facilities and weekly room schedules
- Teacher, Admin, and Super Admin workflows

## Database
This project update is intended for the existing RÉROOM database. It does not include a production database dump or a database reset script.

1. Back up the target database before applying any change.
2. For this update, open phpMyAdmin and select the existing database (`defaultdb` on Aiven production).
3. Run `migrations/20261129_reroom_capacity_duplicates.sql`. It is safe to run again and does not drop or recreate tables.
4. The migration sets facilities already classified as `Classroom` to a 55-student capacity and moves the existing `Computer Laboratory CBS` facility (ID 5 in the supplied Aiven export) under `Building A`. It also adds the duplicate-review fields if missing.
5. Copy `.env.example` to `.env`, then retain your own database and email-service settings. Do not share or upload `.env`.

## Run
From the project folder, run only:

```bash
npm install
npm run dev
```

`npm run dev` automatically starts the backend and Vite frontend, detects the computer's active LAN IPv4 address, and prints both the PC/local URL and the phone/network URL. A PC browser opens automatically.

For phone testing, connect the phone and computer to the same reachable Wi-Fi/LAN and open the printed **Phone / Network** URL. No separate mobile server or manual IP lookup is required.

If Windows Firewall blocks LAN access, allow the local development server through the firewall when Windows prompts you; the project does not disable or modify the firewall automatically.

## Email verification
Fill in the SMTP values in `.env` before using Gmail/email verification. The existing verification flow is preserved: verified accounts can sign in without receiving a new code every time.


## Secure account administration

- Public self-registration is disabled in the frontend and backend. Existing users continue to use the normal sign-in and password-recovery flows.
- Authorized Admin and Super Admin users create Teacher/Admin accounts from **User Management**. Only the one-time provisioning command below can create the initial `SUPER_ADMIN` role.
- The initial Super Admin is created with a bcrypt password hash. The setup command uses the database connection from `.env`, does not print the password, and records a one-time setup lock in `orgroom_security_setup`. If a Super Admin already exists, it preserves that account and locks the setup without creating another one.
- To create the initial Super Admin from PowerShell, run these commands in the project folder. Use a strong password of at least 12 characters containing letters and numbers:

```powershell
$env:SUPER_ADMIN_NAME = Read-Host "Super Admin full name"
$env:SUPER_ADMIN_EMAIL = Read-Host "Super Admin email"
$securePassword = Read-Host "Super Admin password" -AsSecureString
$passwordPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
try {
  $env:SUPER_ADMIN_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($passwordPointer)
  npm run bootstrap:super-admin
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($passwordPointer)
  Remove-Item Env:SUPER_ADMIN_NAME, Env:SUPER_ADMIN_EMAIL, Env:SUPER_ADMIN_PASSWORD -ErrorAction SilentlyContinue
  $securePassword.Dispose()
}
```

Run the provisioning command only once. Do not add these credentials to `.env`, source files, screenshots, or version control. The command uses the same database account-capacity lock as normal account creation.

## Account capacity

The system-wide account limit is centralized in `server/account-config.js` as `MAX_ACCOUNT_CAPACITY = 50`. Change that one value when the approved capacity changes. All existing user rows count toward the limit, including deactivated accounts. The backend enforces the limit while holding a database-level named lock and transaction, so simultaneous account-creation requests cannot create account 51. Existing accounts are never deleted or deactivated by the capacity check.

On backend startup, the existing database initialization routine safely updates the `users.role` CHECK constraint to permit `TEACHER`, `ADMIN`, and `SUPER_ADMIN`, without changing account rows. No database reset or destructive import is required. The SQL schema snapshots have also been updated for new installations.

## Schedule source notes
The database intentionally does not carry over the previous database's unrelated/fake facility catalog, class-meeting/raw-import tables, or unrelated schedule records. Facility names are based on the supplied workbook's final schedule headers. Schedule rows retain the workbook's day, time, course, program/block, instructor, term dates, and source sheet/header information.

Facilities already classified as `Classroom` use a 55-student maximum. Non-classroom facility capacities remain as configured in the database. The application reuses the existing `reservations.attendees` field for the expected student count; it does not add a second headcount column.


## Teacher-to-Admin Messaging

RÉROOM now includes a persistent Teacher-to-Admin chat panel. The blue floating chat button appears at the lower-right of authenticated pages. Teachers have one private conversation with the Admin team; Admin and Super Admin accounts share the Admin inbox. Messages and per-user read positions are stored in MariaDB/MySQL, not in browser storage.

### Database migration

No manual destructive database operation is required. The backend's existing `ensureDatabase()` startup migration creates these additive tables if they do not already exist:

- `orgroom_chat_conversations`
- `orgroom_chat_messages`
- `orgroom_chat_reads`

The repeatable SQL is also provided at `migrations/20261120_teacher_admin_messaging.sql`. It uses `CREATE TABLE IF NOT EXISTS` and does not drop or reset existing tables. Back up the database before deploying any application update, as with any database migration.

### Messaging behavior

- Teacher messages are visible to all active, verified Admin and Super Admin accounts.
- Each Admin/Super Admin has an independent read position, so one administrator reading a conversation does not clear another administrator's unread count.
- The existing `notifications` table is extended with `CHAT_MESSAGE` entries; the existing notifications API remains in use.
- The chat checks for new messages approximately every 3.5–5 seconds.
- The optional notification tone is off by default and can be enabled from the chat header. Browser notification permission is not required.
- Dismissing the in-app message banner or minimizing the panel does not mark messages as read. Opening the conversation marks the messages currently displayed as read for that account.
- Messages are limited to 4,000 characters.

### Login keyboard shortcut

The login view now uses native form submission. Pressing Enter from the email or password field submits the same existing login request as the Sign in button. Browser validation and the existing busy state prevent invalid or duplicate submissions.

### Run

Use the existing setup:

```bash
npm install
npm run dev
```

Configure the same `.env` database and email settings already required by RÉROOM. Do not copy production secrets into source control.

## Super Admin authority update

The current implementation includes the Super Admin approval hierarchy, automatic validation-backed approval for Super Admin reservations, reason-required audited decision overrides, role identity in Profile, global settings, facility and weekly schedule controls, database-backed reports, and read-only audit/decision history. See `SUPER_ADMIN_AUTHORITY_UPDATE.md` for the role matrix, additive database migration, and local test instructions. The migration is also initialized additively by the backend's existing database setup routine.

## Page-by-page first-time guides

- Newly created accounts receive independent role-specific guides for each accessible major navigation section. Each guide can be completed or skipped separately.
- Accounts that existed before the rollout are marked as ineligible for automatic guides, but can open **Profile → Getting Started → View Guides** to replay any section manually.
- The backend persists progress by authenticated user ID and guide key in `orgroom_user_guide_progress`; manual replay does not modify automatic progress.
- The backend applies the additive database update through `ensureDatabase()` at startup. The repeatable SQL migration is `migrations/20261126_page_onboarding_guides.sql`.

Implementation and test notes: `ORGROOM_ONBOARDING_GUIDE.md`.




## Classroom capacity and duplicate booking review

- Classroom reservations require a whole-number student count from 1 through 55. The backend independently enforces this limit on submission and reservation edits. Non-classroom facility capacities retain their existing rules.
- Teacher submissions are checked against that Teacher's active `PENDING` and `APPROVED` reservations using exact time overlap. If a conflict exists, the Teacher can review the details and explicitly continue; the new request stays `PENDING` and is flagged for Admin review.
- Admins see the original conflict details. Approving a flagged request requires a second confirmation. Other requesters' room conflicts and recurring weekly schedules remain blocking.
- `Computer Laboratory CBS` remains the same facility record and is grouped under `Building A`; its facility ID, building code, image, and linked schedule/reservation IDs are retained.
- See `REROOM_UPDATE_NOTES.md` and `migrations/20261129_reroom_capacity_duplicates.sql` for implementation and migration details.


## School Building floor and facility migration (29 November 2026)

For the local XAMPP database, select `orgroom_db` in phpMyAdmin and import/run:
`migrations/20261129_reroom_facility_floors_consultations_pool.sql`. The migration is additive and safe to re-run. It keeps existing facility IDs and linked reservation/schedule records, reuses the existing Activity Area record, and inserts only missing facility names.

The backend also adds the three facility metadata columns automatically at startup. New Consultation Rooms, the two added classrooms, and Pool are marked `schedule_configured = 0`; they remain unavailable for booking until a Super Admin adds a real weekly schedule. The Pool is deliberately labelled with an unspecified location because no verified building/floor information was supplied.

The Available Rooms page groups School Building facilities by Ground Floor, Second Floor, and Third Floor. Any School Building facility without verified floor information appears under `Floor not specified`. The Super Admin facility editor can maintain floor and location descriptions.

## Interactive Facility Availability Calendar

The latest calendar enhancement and its verification notes are documented in [`REROOM_INTERACTIVE_AVAILABILITY_CALENDAR_UPDATE.md`](./REROOM_INTERACTIVE_AVAILABILITY_CALENDAR_UPDATE.md). The feature uses the authenticated database-backed `/api/facility-availability` endpoint and the existing reservation form/workflow; no schema migration is required for this revision.


## Critical improvements and automated tests

See [ORGROOM_CRITICAL_IMPROVEMENTS_REPORT.md](./ORGROOM_CRITICAL_IMPROVEMENTS_REPORT.md) for the current implementation scope, known limitations, and verification status. Run `npm test` to execute the isolated backend rule tests. Run `npm run build` after `npm ci` before any deployment.

## December 13, 2026 — Campus Schedule and Person Finder Integration

The project now merges recurring Teacher timetable occurrences from `weekly_room_schedules` into the authenticated campus calendar and Person Finder. It includes schedule-only Teacher search, private reservation notes, and the explicit actual-room-usage session controls preserved from the interactive calendar revision.

For the additive database changes, see `database/migrations/2026-12-13_complete_schedule_calendar_person_finder.sql`. Back up the existing database before applying it in phpMyAdmin. Do not run the older one-shot `2026-12-12_actual_room_usage_sessions.sql` separately after the comprehensive migration. Review `REROOM_IMPLEMENTATION_REPORT.md` for implementation details, test results, database limitations, and verification steps. No production deployment or live migration was performed as part of this package update.
