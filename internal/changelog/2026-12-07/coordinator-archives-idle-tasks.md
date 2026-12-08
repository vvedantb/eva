# Coordinator can archive idle tasks

- A project coordinator's `archive_task` now accepts any idle task of its project, not only tasks that have not started. A finished task stays "in_progress", so status no longer blocks.
- Idle means: no open turn, no scheduled run, no queued message, and no draft or open PR (`idleProjectTask`, `mcp/projectQueries.ts`).
- A refusal names the reason (running, or open PR #N) and the next step.
- `update_task` keeps its rule: the coordinator changes only tasks that have not started.
