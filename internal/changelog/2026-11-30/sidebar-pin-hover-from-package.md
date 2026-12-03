# Sidebar pin and hover come from @vvedantb/ui

- `apps/web`, `@eva/shared` and the Chrome extension now use `@vvedantb/ui` 0.83.0. That release ships the pin button, the hover peek, the floating panel card, the dock arrow and the pop-in and pop-out motion that Eva had built itself.
- The "Pin or hover sidebar" experimental flag is gone. Pin and hover is now the default for everyone. The rail's "Show sidebar" / "Hide sidebar" tile is gone, because the pin button in the panel header replaces it.
- Eva's own `useSidebarPeek`, `useSidebarHoverPin` and `FloatingCard` are deleted. `Sidebar.tsx` passes `collapsed`, `onCollapsedChange` and the package `useSidebarPeek()` to `Sidebar.Root`, and reads `previewPath` to show the hovered tile's panel. `SidebarPinButton` wraps `Sidebar.PinButton`.
- The backend no longer sets or returns `sidebarHoverPin`. The stored field stays optional so existing user rows still validate.
