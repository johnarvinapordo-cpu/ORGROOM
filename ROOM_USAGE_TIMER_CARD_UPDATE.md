# RÉROOM — Room Usage Countdown Card Update

The reservation timer card remains visible in Upcoming Reservations and reservation cards. Before the user explicitly starts room usage, the card shows “Starts when room use begins” and does not run a countdown.

After the backend confirms the usage session as `IN_USE` and supplies `actualStartedAt`, the card starts a server-time-synchronized countdown to the approved reservation end time. The countdown is based on the approved reservation end timestamp; it does not begin merely because the reservation is approved or its scheduled start time arrives. When usage is completed or marked not used, the countdown is stopped and the card displays a stopped state.

The existing Start Using Room / Finish Using Room controls and backend usage-session endpoints are unchanged. No database migration is required.
