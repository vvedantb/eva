# Sidebar pin behind a flag, local storage, no Next.js leftovers

- The pin button, hover overlay and rail tile preview are now behind the `sidebarHoverPin` experimental flag ("Pin or hover sidebar" in Experimental settings). Off keeps the "Hide sidebar" rail tile
- The sidebar state is stored in `localStorage` under `eva-sidebar-collapsed`. The old `sidebar-collapsed` cookie is no longer read, so users who hid the sidebar start docked once
- Removed every `"use client"` directive from `apps/web` and `packages/backend` (a Next.js directive that Vite ignores), and two Next.js to TanStack migration docs
