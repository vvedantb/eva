# Sidebar panel pops in and out like the sandbox card

- The unpinned hover panel grows out of the hovered rail tile and shrinks back into it, with the package dock motion (`dockPopIn`, `dockPopOut`) the sandbox card uses. Moving between tiles while open swaps the content with no new pop. The sidebar width no longer slides in this mode
- The pin button is the dock tile (`shellDockTileProps`), so pin and unpin animate again with the pin flag on; they snapped before because the "Hide sidebar" tile they aimed at is hidden
- Page motion off skips both, as the dock motion already does
