# Smaller usage checks and notification reads

## Before
- The usage indicator read team and app environments to check whether a shared token existed. It also read shared accounts for other providers.
- Opening the web app loaded 100 notifications just to mark them as already seen.

## After
- The compact provider record tracks token presence. The indicator and manual refresh use the same lookup, with team credentials taking precedence.
- Account pickers reuse the viewer's repository access scope and still check session privacy. Provider-specific reads use a separate index to keep the unfiltered account order.
- Web alerts start at the latest delivery timestamp. A mention can arrive later when routing finishes. Inbox history, email and mobile push keep their existing behavior.

## Research
- The usage query read 231,294 bytes across twelve calls in a short production sample. Eight calls missed the cache.
- The notification listener read 211,948 bytes in two calls during the evening sample.

## Decisions
- Keep token values out of the presence check. A missing marker falls back to the original environment until backfill.
- Include alerts at the cursor timestamp and deduplicate by ID so bursts can share a timestamp.
