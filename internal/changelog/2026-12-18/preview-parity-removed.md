# Preview comments: parity check removed (3/3)

- The direct-link card and drawer are now Eva's own React components, so the injected copy and the check that compared it are gone: `scripts/preview-parity.mjs`, `/dev/preview-parity`, `pnpm preview:parity` and the CLAUDE.md rule.
- `pnpm preview:theme` (`scripts/preview-toolbar-theme.mjs`) still regenerates the injected toolbar's fallback palette. It imports `readPreviewToolbarTheme` through Vite, so it needs no dev page.
- `PreviewToolbarTheme` lost 12 fields that only the deleted card and drawer used.
- Fix: on a direct link, the drawer now reloads right after a comment is posted (`TokenConvexClient.refresh`). Before, it waited for the next 3 s poll, and a background tab never showed it.
