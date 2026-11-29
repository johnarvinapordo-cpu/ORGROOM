# RÉROOM Page-by-Page Onboarding Guides

## Behavior

- Each authenticated user's first visit to an eligible navigation section can open that section's own short guided tour.
- The supported pages mirror the real navigation and current role: Teacher (Dashboard, Available Rooms, Calendar, My Reservations, Settings); Admin (Dashboard, Pending Requests, Reservations, Facilities, Calendar, Room Usage Check, User Management, Settings); Super Admin (the Admin sections plus System Oversight).
- Dashboard guides also point out the existing Notifications and Messages controls; they are not represented as invented sidebar pages.
- Every guide has its own `(user_id, guide_key)` completion record. Finish stores `COMPLETED`; Skip, the close button, or Escape stores `DISMISSED`. Resolving one section does not affect any other section.
- The guide content and server-side guide allowlist use the role from the authenticated database session. The client does not submit or select its own role.
- The guide opens only after the current navigation page is rendered. If a target is hidden or unavailable at the current viewport, the guide explains the step in a centered fallback card.
- Next, Back, Skip, Finish, Escape, keyboard arrow navigation, responsive layout, and reduced-motion preferences are supported.

## Existing-account protection

- During database initialization, every account that already exists receives an `orgroom_user_preferences` row with `onboarding_auto_enabled = 0`, using `INSERT IGNORE` so existing preference data is preserved.
- New accounts created through User Management are given `onboarding_auto_enabled = 1` in the same database transaction as account creation. The one-time Super Admin bootstrap script does the same for a newly provisioned Super Admin.
- This means accounts that existed before the rollout are not unexpectedly interrupted. A missing progress row means that a specific section has not yet been completed or skipped, but it triggers automatically only when the account is explicitly eligible.

## Persistence

- `orgroom_user_preferences` keeps the per-account automatic-onboarding eligibility flag and retains the previous single-guide columns for backwards compatibility. The rollout makes the legacy resolved-at field nullable so newly created accounts can begin with no completion timestamp; existing timestamps are preserved.
- `orgroom_user_guide_progress` stores one independent row per user and section, with `COMPLETED` or `DISMISSED` and its timestamp.
- The backend creates/updates these structures in `ensureDatabase()` during startup. The additive repeatable migration is `migrations/20261126_page_onboarding_guides.sql`.
- Authenticated endpoints:
  - `GET /api/user-preferences/page-guides`
  - `POST /api/user-preferences/page-guides/:guideId` with `{ "status": "COMPLETED" }` or `{ "status": "DISMISSED" }`
- The server derives account ID and role from the existing session, checks the guide key against a role-specific allowlist, and only allows automatic progress writes for accounts marked eligible.
- Manual replay from **Profile → Getting Started → View Guides** does not call the progress-write endpoint and never resets or overwrites automatic progress.

## Local verification

1. Install dependencies with `npm ci`.
2. Start RÉROOM using `npm run dev` and sign in.
3. For a newly created test account, visit Dashboard, then another accessible section. Each section should show its own guide until that section is finished or skipped.
4. Refresh or sign out/in and revisit resolved sections. They should not automatically reopen.
5. Open Profile → Getting Started → View Guides. Replay a completed or skipped guide and confirm the saved automatic status does not change.
6. Sign in as a pre-existing account. It should not receive automatic guides, but manual View Guides should remain available.
7. Repeat with Teacher, Admin, and Super Admin accounts. Confirm the manual list and automatic guides contain only sections authorized for that role.
