# Paged Quick Tasks and Today

- Quick Tasks board and list load each status column in pages of 30 (`agentTasks.listQuickTaskPage`); scrolling to a column's end loads the next page.
- Search, filters and sort run on the server with the same rules as before (`quickTaskMatches`, `applyQuickTaskFilters` in `@eva/shared`). Updated, created and status sorts read through new indexes; title, priority, last-run sorts and search sort the newest 1,000 tasks per app per column in memory.
- Column counts come from `agentTasks.countQuickTasks`; past 4,000 tasks a count shows "N+".
- "All apps" merges the apps on the server, so sort order holds across apps.
- Today pages its timeline on the server (`today.listStandupPage`) with "Load older", replacing the cap of 31 posts per app.
- `usePagedColumns` (`@eva/shared/pagedColumns`) pages several columns of one query, pinning each page's end so pages keep tiling while rows move.
- The phone uses the same paged queries through shared hooks (`useQuickTaskColumns`, `useStandupTimeline` in `@eva/shared`): Quick Tasks sections get "Load more", Today gets "Load older".
- `getAllTasks`, `projects.list` and `listStandups` are unchanged for installed APKs. Projects stay unpaged: their stage is derived from task, PR and report facts, so storing it needs its own change.
- A page of 50 tasks or fewer reads each task's own session and open turns (`chatTurnFlagsForSessions`, `findOwnedSession`) instead of every live session and open turn in the repo. Load test at 100× (3,000 tasks): a column's first page went from 444 ms and 1,572 docs to 109 ms and 121 docs.
