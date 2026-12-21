# Project routines: backend, coordinator tools, gates and events

- New `projectRoutines` table: a recurring prompt that wakes the project coordinator on a cron (in the person's time zone) or on project PR events (`pr_merged`, `ci_failed`, `pr_feedback`, task PRs only).
- Cron routines register through `cronManager`; `safeReplaceCron` now takes an optional `tz`. `nextRunAt` comes from `nextCronRunAt` in `@eva/shared/cronSchedule`.
- Each tick skips when the project is Done or deleted, a wake of the routine is still pending, or its optional gate (`task_failed_or_stuck`, `pr_ci_failing`, `pr_new_review_comments`) finds nothing. Otherwise it wakes the coordinator through `projectCoordinatorWakes` (reason `routine`).
- 3 failed runs in a row, or a creator without repo access, turn the routine off and post a warning in the project chat.
- Coordinator tools: `create_routine`, `update_routine`, `set_routine_enabled`, `delete_routine`, `list_routines`. Cap: 10 routines on per project.
- Public API for the Routines tab: `api.projects.listRoutines`, `setRoutineEnabled`, `deleteRoutine`. Plain-words text ("Weekdays 09:00", "When a project PR merges") lives in `@eva/shared/projectRoutines`.
- No migration or backfill: the table is new.
