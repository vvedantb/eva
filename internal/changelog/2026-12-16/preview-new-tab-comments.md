# Preview in a new tab: Comments and Send to Eva

- A preview opened from Eva in a new tab (the `/p/…` wake link, or "Open in new tab") now has the Comments button and "Send to Eva". Before, it showed no Comments, and Select element said "Copy for Eva".
- Cause: only the `/preview-auth` grant carried the comments token. `getPreviewUrl` (used by `/p/…`, the Preview tab and MCP `get_preview_url`) signed a grant without it.
- `previewGrant.signUserPreviewGrant` now adds the comments claims to every user grant. `previewComments.linkTarget` is an internal query keyed by Clerk id, so the MCP path (no identity) works too.
