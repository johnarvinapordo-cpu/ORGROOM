# RÉROOM session inactivity timeout

## Production defaults

- Inactivity expiration: 15 minutes.
- Warning: begins at 13 minutes, with a two-minute countdown.
- Absolute session lifetime: 12 hours from session creation. Activity never extends it.
- Roles: Teacher, Admin, and Super Admin.

The implementation reuses `auth_sessions.last_seen_at`, `auth_sessions.expires_at`, and `orgroom_audit_logs`. No SQL migration is required, and no existing records are reset or deleted as part of this feature.

## Optional shortened local test

To test without waiting 15 minutes, set both environment variables to the same duration in the local backend `.env` and frontend `.env` (or the environment used by Vite):

```dotenv
SESSION_IDLE_TIMEOUT_MS=180000
VITE_SESSION_IDLE_TIMEOUT_MS=180000
```

This makes the test session expire after three minutes; the warning begins after one minute and still displays a two-minute countdown. Restart both local processes after changing the values.

**Remove these overrides after testing.** Leave both variables unset for the required production behavior of 15 minutes. Do not set shortened values in Render or Vercel production environments.

## How activity is counted

Browser-initiated pointer, keyboard, input, change, submit, wheel/scroll, and touch interactions update a shared local activity timestamp. Activity signals are throttled and sent to `POST /api/auth/activity`. Ordinary API calls, polling, notifications, schedule refreshes, and SSE traffic do not update `last_seen_at`.

The backend checks inactivity and the original absolute expiration on every authenticated request. An expired idle session is deleted before the request is rejected. The automatic logout audit event is `USER_AUTO_LOGOUT_INACTIVITY` and contains no token or password.

## Manual verification checklist

1. Sign in as Teacher, Admin, and Super Admin.
2. Leave the page idle and verify the warning appears at 13 minutes.
3. Select **Stay Logged In** and verify the backend accepts the activity confirmation.
4. Leave the page idle through the countdown and verify the login screen appears.
5. Keep two tabs open; test activity sharing, manual logout, and timeout logout.
6. Leave background polling running without user input and verify it does not prevent expiration.
7. Call a protected API using an expired bearer token and verify it returns HTTP 401.
8. Verify the matching `USER_AUTO_LOGOUT_INACTIVITY` event appears in the existing audit log.
9. Confirm activity does not change the original `auth_sessions.expires_at` value.

The automated tests in `test/session-timeout-security.test.js` are structural regression checks. They do not replace the manual browser, live-database, or three-role verification above.
