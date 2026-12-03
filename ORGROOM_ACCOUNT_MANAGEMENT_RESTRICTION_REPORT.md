# ORGROOM – Account Management Restriction Report

## Source

This update starts from the latest supplied project archive available in the conversation: `ORGROOM-ROLE-SEPARATION-UPDATED.zip`. No older project archive was used as the base.

## Implemented changes

1. Changed shared account permissions so only `SUPER_ADMIN` can create `TEACHER` and `ADMIN` accounts.
2. Changed shared account permissions so only `SUPER_ADMIN` can update or deactivate existing `TEACHER` and `ADMIN` accounts. Existing protections against modifying a `SUPER_ADMIN` account remain in place.
3. Changed all five account-management APIs to use `requireSuperAdminAuth`: `GET /api/users`, `GET /api/users/capacity`, `POST /api/users`, `PATCH /api/users/:id`, and `DELETE /api/users/:id`.
4. Removed the account-management item from the regular Admin sidebar and Admin allowed-tab list. Direct navigation to `#user-management` by a regular Admin normalizes back to an allowed page; the page renderer also requires Super Admin.
5. Kept the account-management navigation in the Super Admin sidebar and Super Admin mobile navigation.
6. Kept operational Teacher lookup available to regular Admin through the existing Person Finder and reservation/search data. The global search account lookup for regular Admin is limited to Teacher records; it does not provide the account-management API or controls.
7. Updated the Super Admin account page label to `SUPER ADMIN ONLY`.
8. Added regression tests for the shared permission rules, backend route guards, and frontend navigation/render restrictions.

## Data and scope

- No SQL migration is required.
- No database records were changed or deleted.
- Account deletion continues to use the existing deactivation behavior, preserving account and reservation history.
- Reservation approval logic was not changed.
- No production deployment or push was performed.

## Test results actually performed

- `node --check server/auth-server.js`: passed.
- `node --check shared/role-permissions.js`: passed.
- `node --check test/account-management-security.test.js`: passed.
- `npm test`: **39 passed, 0 failed**.
- Static source tests confirm the account list, capacity, create, update, and deactivate routes call `requireSuperAdminAuth`; they also confirm Admin navigation omits account management and only Super Admin renders the management page.

## Tests not performed

- No live HTTP requests were sent with actual Admin and Super Admin sessions. The API restrictions were verified through route-source regression tests and the shared permission tests, not through an authenticated running backend.
- No real Super Admin/Admin login session was available for visual verification.
- No browser screenshots were captured. `node_modules` is not present in the supplied working environment, so the Vite build and browser UI tests could not be run.
- Existing users were not used as test fixtures and no fake users were created.

## Account-role approval hierarchy limitation

The supplied source archive contains no account-role request/approval endpoint, screen, table, or migration implementing Teacher-to-Admin and Admin-to-Super-Admin role-upgrade requests. Because that workflow is not present in the source, this update did not invent or replace it. Its requested hierarchy therefore remains unverified and requires the source/schema for that separate feature if it exists elsewhere.

## Local verification

From the extracted `REROOM` directory:

```powershell
npm install
npm test
npm run dev
```

Log in separately with the existing Super Admin and regular Admin accounts. Confirm that Super Admin sees `Admin & Teacher accounts`, while regular Admin has no such sidebar item and cannot open the account page directly. For backend verification, send authenticated requests to the five `/api/users` routes using the regular Admin session and confirm they return HTTP 403; repeat with the Super Admin session to verify authorized access.
