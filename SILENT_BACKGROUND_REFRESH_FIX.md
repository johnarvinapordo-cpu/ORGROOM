# RÉROOM – Silent Background Refresh Fix

## Root cause

The Room Calendar availability effect in `src/App.jsx` depended on `rooms`, `reservations`, and `weekly`. The app's 10-second global polling and live system-change events replace those arrays, which caused the calendar effect to clean up and restart. Each restart performed another availability request and re-enabled the initial loading state. The calendar also replaced its entire availability map on every 15-second response, even when the response was identical. At the application level, concurrent event-stream, focus, and interval triggers could also issue overlapping full-data requests, and identical payloads were always passed to React state setters.

## Changes

- The calendar availability effect now depends only on the visible date range and explicit retry state. The existing 15-second availability polling remains enabled.
- The first-load loading indicator is only used for the first request for the current date range; background polls do not turn it on.
- Availability requests are single-flight within the calendar effect. Focus and interval triggers skip a request while one is already running.
- Obsolete date-range requests are aborted during effect cleanup.
- Availability data is compared before updating state, so identical responses preserve the existing object reference.
- Global facility/reservation/schedule refreshes are single-flight across polling, focus, and server event triggers.
- Global room, reservation, and weekly schedule state is only replaced when the returned data differs.
- `Calendar` is memoized, and its booking and clear-search callbacks are stable, so unrelated parent updates do not needlessly render the calendar.
- Existing event-stream updates, 10-second data polling, 15-second availability polling, backend reservation validation, and capacity/time preference logic remain enabled.

## Files modified

- `src/App.jsx`

## Verification

- Existing automated test suite: 48 passed, 0 failed.
- Babel JSX parser: `src/App.jsx` parsed successfully.
- Production build: not verified. The supplied `node_modules` contains Windows-only optional native packages; Vite/Rollup cannot run in this Linux environment until dependencies are freshly installed for the target platform (`npm install` or `npm ci`).
- Browser flicker, mobile/tablet rendering, and live Aiven reservation synchronization were not directly tested in this environment.

No database migration was added. No production deployment or Git push was performed.
