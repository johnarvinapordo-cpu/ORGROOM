# Dashboard Data Analytics update

Adds a Data Analytics section with charts to the Teacher, Admin and Super Admin dashboards.

- `shared/dashboard-analytics.js` – pure calculations (status counts, weekday and start-hour demand, schedule occupancy by hour, approval rate, decision time, top rooms, hours by building).
- `src/DashboardAnalytics.jsx` + `src/dashboard-analytics.css` – SVG charts (no new packages, no new endpoints, no database change).
- `src/App.jsx` – renders `<DashboardAnalytics/>` in `Overview` (Teacher), `AdminDashboard` and `SuperAdminDashboard`.
- `test/dashboard-analytics.test.js` – 8 tests; `npm test` now runs 47 tests.

Run `npm install` then `npm run build` once to confirm the production build on your machine (node_modules is not included in this zip).
