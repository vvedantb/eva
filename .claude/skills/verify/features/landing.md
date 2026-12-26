# Landing page

## Sub-features

- Compact page (default) and full marketing page (`VITE_NEW_LANDING=true`).
- Forced dark theme on both.

## How to get to it (user POV)

Open `/` while signed out.

## Driving it with agent-browser

Use a fresh session: `agent-browser --session signed-out open http://localhost:5173/`. Check that `<html>` has `data-landing` and the `dark` class, then take a screenshot.

## Gotchas

- Changing `VITE_NEW_LANDING` needs a dev server restart.
- The compact page has no Ultra Silk backdrop.
- The dev server shows a "Sign in as Eva" button.
