# Preview comment surfaces use Eva's thin scrollbar

- The injected comments drawer and comment card showed a white native scrollbar on the dark theme.
- Cause: the shadow-DOM hosts had no `color-scheme` and no scrollbar styles.
- Fix: the toolbar theme carries `colorScheme`; `applyTheme` sets it on each host, and `SCROLLBAR_CSS` (copied from Eva's `globals.css`) is scoped to the card and drawer shadow roots.
- The host app's own scrollbars are unchanged.
