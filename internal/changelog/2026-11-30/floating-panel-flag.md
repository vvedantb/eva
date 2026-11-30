# Floating sidebar panel only with the pin flag

- The floating card look now follows the `sidebarHoverPin` flag ("Pin or hover sidebar"). With the flag off, the panel is flat and blends into the page as before (`bg-sidebar`, no inset or radius)
- The light-theme `--segment` row highlight is scoped to the floating panel (`.vt-panel[data-floating]`), so the flat panel keeps the package highlight
- `docs/eva-ui.md` has a names table for the app chrome: app rail, sidebar panel, sandbox rail, sandbox card
