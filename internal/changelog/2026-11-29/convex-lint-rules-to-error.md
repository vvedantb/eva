# Convex read rules are errors, with bounded reads

- `convex-no-collect-in-query`, `convex-no-filter-in-query` and `convex-no-time-or-random-in-queries` are now `error` in `.oxlintrc.json`. All 293 warnings are fixed with no exemptions.
- `_shared/readLimits.ts` holds the named limits (`SMALL_SET_LIMIT`, `LIST_LIMIT`, `WIDE_LIMIT`) and `readAllPages`, which reads every row in `READ_PAGE_SIZE` pages through convex-helpers `paginator`. `ctx.db.paginate` allows one call per function, so jobs that must see every row use the paginator and never truncate.
- Small index-bounded sets and UI lists use `.take` with a named limit. Lists that can exceed the limit stop at the limit.
- `.filter` calls became an index or a TypeScript filter after a bounded read. Standalone-session scans share `_sessions/standaloneScan.ts`.
- `getProjectProgress` takes `nowMs` from the client, stepped every `PROJECT_PROGRESS_CLOCK_MS` (5 minutes) by a quantised clock on web and mobile. The query no longer calls `Date.now()`, so it caches between steps.
