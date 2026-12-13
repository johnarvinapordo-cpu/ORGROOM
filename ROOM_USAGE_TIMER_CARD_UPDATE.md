# RÉROOM — Upcoming Reservation Actual-Usage Timer Update

## Change

The Upcoming Reservations card no longer displays a countdown to the approved scheduled start time or a countdown to the scheduled end time.

It now displays a timer only when the reservation's persisted usage record has `usage.status === 'IN_USE'` and an `actualStartedAt` timestamp. The displayed elapsed duration reuses the existing `UsageElapsedTimer`, which derives elapsed time from the server-recorded actual start timestamp and synchronizes against `/api/server-time`.

When a reservation is approved but not yet explicitly started, the card displays no timer. When the usage session is completed, the card also displays no running timer. The existing Start Using Room / Finish Using Room controls, backend usage endpoints, Admin monitoring, audit behavior, and scheduled reservation times are unchanged.

## Files changed

- `src/App.jsx` — replaced scheduled countdown rendering in `ReservationTimerCard` with an actual-usage-only timer.
- `ROOM_USAGE_TIMER_CARD_UPDATE.md` — this report.

## Verification

- `node --test`: 66 tests passed, 0 failed.
- `npm run build`: not completed because Vite is not installed in the extracted project environment (`sh: vite: not found`). No claim of a successful production build is made.
- No deployment or production database changes were performed.
