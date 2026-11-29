# Sidebar panel shows on hover, with a pin

- The panel beside the rail has a pin button in its header. Pinned is the default and keeps today's behaviour
- Unpinned, the panel hides. It opens as an overlay when the pointer or focus enters the sidebar, and closes 350 ms after it leaves
- The panel stays open while a menu opened from it is open
- The rail "Hide sidebar" tile is gone. The pin and the `toggleSidebar` shortcut set the same stored state
- Desktop only. Below `md` the sidebar stays a drawer
