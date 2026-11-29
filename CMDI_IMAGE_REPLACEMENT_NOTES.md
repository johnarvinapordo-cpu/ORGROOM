# CMDI Campus Image Replacement (Update 2)

## What changed
- `public/cmdi-campus.jpg` now contains the newly supplied CMDI campus photograph (1672 x 941).
- `public/campus-courtyard-bg.webp` was removed; it is no longer used anywhere.
- In `src/calm-campus.css`, the 5 `url('/campus-courtyard-bg.webp')` references (dashboard welcome banners for teacher/admin and related campus panels) were repointed to `url('/cmdi-campus.jpg')`. The 2 login references already used `/cmdi-campus.jpg`.

## Where the image now appears
- Login / authentication background
- Teacher and admin dashboard welcome banners

## Preservation
Only the image file path in those CSS lines was changed. Overlays, sizing, positioning, responsive rules, transitions, themes, application code, database, and permissions were left untouched.

## Validation
Reference check only (no remaining references to `campus-courtyard-bg.webp` in source). A production build / browser test was not run in this environment.
