# Unified Loading Screen Update

## What changed
- `src/App.jsx`: added a shared `ReroomLoader` component (blue wave background, faded CMDI building, ringed RÉROOM logo, wordmark, status text, progress bar). `StartupScreen` (opening the system / restoring session / preparing workspace / login) and `LogoutTransition` now render it.
  - Opening the system: "Restoring your session..." then "Preparing your campus workspace..."
  - Login: "Signing you in securely..."
  - Logout: "Signing you out securely..."
- `src/calm-campus.css`: appended `.reroom-loader*` styles (light + dark mode, mobile, reduced-motion). Nothing existing was edited.

## Preserved
- The startup error screen ("We couldn't prepare your workspace" + Try again) keeps its original markup and styling.
- All timing, authentication, session restore, logout API call, role routing and data loading logic are untouched.
- Background uses `/cmdi-campus.jpg` (no new assets).

## Validation
Visual check of the markup/CSS in a headless browser (light, dark, mobile). A full Vite build and live login/logout test were not run in this environment.

## Design refinement (v4)
- Waves are now separate layers anchored to the top-left, bottom-right and bottom/top edges, so they stay visible on phones and tablets instead of being cropped.
- Added layered translucent waves, double glow lines, a soft gradient base, CSS dot grids, and a slow wave drift (disabled for reduced-motion).
- Design only; no logic or features changed.
