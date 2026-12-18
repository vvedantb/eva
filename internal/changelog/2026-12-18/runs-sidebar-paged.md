# Runs tab: group sidebar and paged runs

## Before

- The Runs tab loaded every run in the range at once (`logs.list`), then grouped them in the browser.

## After

- The period total stays on top. A left sidebar lists the groups (Projects, then Not in a project) with each group's spend, from `logs.runGroups`. There is no "All runs" entry; the largest group opens first, and `?group=` keeps the choice in the URL.
- The picked group loads 25 runs at a time with Show more (`logs.runsPage`, `useRunsPage` in `@eva/shared/runsPage`). Search runs on the server, within the group.
- Phone: the group list first; tapping a group opens its runs with search and Show more.
- New indexes on `logs`: `by_project` now `[projectId, createdAt]`; `by_repo_project_type_and_created`.
- A run's project is now stored on its row: `insertLog` tags quick-task runs (and legacy project runs) with their project, and `retagTaskLogs` updates a task's runs when it joins or leaves a project. `logs.list` is deleted.
- "designSession" runs show as "Design Sessions".

## Decisions

- Paging by index needs the project on the row, so the read-time project lookup is replaced by tagging at write time plus a backfill.

## Follow-ups

- Run on prod after deploy: `npx convex run dataMigrations:run '{fn:"dataMigrations:tagTaskLogProjects"}' --prod` (and `splitLogResultEvents` if not yet run).
- Session runs never record their project, so project chats still count under Sessions.
