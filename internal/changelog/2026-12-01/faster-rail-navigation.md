# Faster rail navigation: cached per-app lists, batched label measuring, per-page failed flag

- The per-app list hooks (`usePerAppRows`, `GlobalSessionsSidebar`, `GlobalAutomationsSidebar`, `useAppStandups`) read through the `convex-helpers` query cache. Going back to Projects, Sessions or Quick Tasks within five minutes makes no new list queries.
- `MarqueeOnHover` moves into the app (`lib/components/MarqueeOnHover.tsx`) with the same CSS contract. One shared `ResizeObserver` measures every label in one pass (all reads, then all writes). The package version measured each label in its own frame callback, so a board of ~80 cards forced ~80 page layouts (~350 ms).
- `listQuickTaskPage` rows carry `hasFailedRun` (`taskRunFailure` per 30-row page). The web board and the phone list stop calling `getTaskIdsWithFailedRun` with every loaded task id: that query read about four documents per task and re-ran when any loaded task's chat changed. Project task lists still use it.
- A task card mounts its Archive and Move confirm dialogs on first use instead of on render.
