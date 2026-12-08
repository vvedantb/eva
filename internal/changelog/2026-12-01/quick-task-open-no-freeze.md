# Quick Tasks: opening a card no longer freezes or flashes

- Clicking a card on `/quick-tasks` showed a narrow copy of the board and froze the page for seconds (7 s+ at 3× CPU slowdown) before the task opened.
- Cause: `_global.tsx` chose its layout from `useLocation()`, which moves to the task address at click time while the board stays mounted until the task route is ready. The board lost its full-height layout, so every Virtuoso column rendered all rows and kept loading pages (38 → 230 cards).
- `_global.tsx` and `Sidebar.tsx` now share `useRenderedPathname` (the router's resolved location), so the outgoing page keeps its layout until the swap.
