# PR watch wakes only on real problems

- Passing checks no longer wake the agent. Only failed checks, new comments and conflicts wake it.
- A cancelled check counts as pending, not failed: CI cancels a run when a newer push replaces it.
- After deploy, run `npx convex run dataMigrations:dropPrWatchPassed --prod`, then delete the migration and `watch.passed`.
