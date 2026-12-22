# Web sidebars: no List tab

- The Sessions sidebar shows a Board nav row and the Projects sidebar shows Board and Timeline rows (`RailViewNav`, the Home sidebar's stacked rows), not segmented tabs. The sidebar is the list, so the List tab only opened an empty picker page.
- The Sessions rail icon opens the Board. The Projects rail icon opens the last of Board or Timeline, Board by default; a saved "list" falls back to Board.
- On any other page no row is active.
- Web views live in `SIDEBAR_RAIL_VIEWS` (`railViewPaths.ts`); `railViewAt` returns null off a view page. The phone keeps its List view from `@eva/shared/railView`.
