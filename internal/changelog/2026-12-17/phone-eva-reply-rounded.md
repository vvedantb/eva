# Phone: Eva's reply bubble is rounded, as on web

- `MessageContent` draws a fill and radius only for a user message, so Eva's and Ave's reply bubbles on the phone were square grey boxes. `AveReply` now sets the web look: `EVA_THEME.surfaceSecondary` fill (new in `@eva/shared`, light `#efefef`, dark `#242323`, neutral `#3a3b3e`, the web `--surface-secondary`), radius 16 (`rounded-surface`), `px-3 py-2`.
- The task bubble in "View conversation" gets the same radius and `px-3 py-2` as the web `ViewedMessage`.
- Person bubbles are unchanged.
