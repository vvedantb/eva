# Sidebar card points at its rail tile

- The floating sidebar card draws the package `DockArrow` on its left edge, level with its rail tile: the active tile when pinned, the hovered tile when the unpinned panel is open. It slides between tiles with the tab timing and matches the card (`bg-sidebar`, `hairline`)
- `useDockArrow` now runs the card's pop-in and tile switch, so `useSidebarPeek` only runs the pop-out (card and arrow together)
- The floating card is its own component, so the arrow hook mounts with it after the pin flag loads
