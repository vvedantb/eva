# Stats page: analytics stay under the 16 MB read limit

- `getImpactStats`, `getActivityTimeline` and `getActivityHeatmap` failed in prod with "Too many bytes read" (p95 17.2–17.4 MB, Axiom `eva`, 7 days to 08 Dec 2026). Each task read its session and every closed turn (prompts included), one fan-out per task.
- New slim table `taskRuns`: one row per closed task-mode turn (task, repo, turn, start, finish, succeeded). `closeTurn` writes it through `onTaskRunTurnClosed`; a repo move and repo delete drop the rows. `listFinishedTaskRuns` is gone.
- New index `pullRequests.by_repo_and_createdAt`. Analytics read runs and task PRs by repo and time, one index range per repo, never one read per task.
- Timeline reads tasks updated in the window, not every task in the repo. First try with a window: one capped `by_task` read per done task in it.
- Impact "PRs shipped" and time to PR count a task's PRs opened in the window, not its older PRs. Leaderboard already did this.
- Rollout: after the Convex deploy, run `npx convex run dataMigrations:run '{fn: "dataMigrations:backfillTaskRuns"}' --prod`. Until it ends, run counts show only new runs.
- Query args and return shapes did not change; web and phone need no change.
