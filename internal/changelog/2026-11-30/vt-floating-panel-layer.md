# The open unpinned sidebar stays above the page during a page swap

- During a page view transition the browser paints the transition layer above the whole document. Only the page was named, so the incoming page covered the open unpinned sidebar for the length of the swap
- While the unpinned sidebar is open (`[data-sidebar-peek]`), `.vt-panel` now takes the `panel` transition name on every swap, and `::view-transition-group(panel)` has `z-index: 1`, so it stays above the page
