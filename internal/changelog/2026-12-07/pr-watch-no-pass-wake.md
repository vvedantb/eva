# PR watch skips passing checks

- Passing checks no longer wake the agent. Only failed checks, new comments and conflicts wake it.
- After deploy, run `npx convex run dataMigrations:dropPrWatchPassed --prod`, then delete the migration and `watch.passed`.
