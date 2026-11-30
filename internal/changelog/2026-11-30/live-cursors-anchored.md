# Live cursors point at the same element on every screen

- Cursors were sent as viewport percent, so a different window size or scroll put them on the wrong thing. The sender now also sends the DOM path of the element under the cursor (`tag:index` steps from `<html>`) and the point inside it. The receiver resolves the path and falls back to percent when the tree differs.
- The interactive element under a teammate's cursor gets an outline in their accent colour; a click shows one ring (`.live-cursor-click`, 500 ms).
- While following, the follower's matching scroll container scrolls to the teammate's scroll ratio.
- Cursors move with a 150 ms linear transform transition and now show on every signed-in page (mounted in `AppShellChrome`, not the repo layout).
- `presence.updateCursor` takes optional `anchor`, `ax`, `ay`, `hover`, `scrollPath`, `scrollRatio`, `click`; web parses presence data with Zod.
