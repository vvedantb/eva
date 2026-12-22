# Every session has a task record; quick tasks open at /sessions/N

- Every standalone session gets a task record (`sessions.owner.taskId`): status, priority, labels and a Board card. It keeps its session page, number and runtime.
- New sessions get the record at once (In progress). Renames, generated titles and archive follow onto the record: archived is Done when a PR merged, else Cancelled.
- Every quick task gets its session at once, so it has a session number. It opens at `/sessions/N` in the quick task layout: the Task surface at `/sessions/N/task`, sandbox tabs at `/sessions/N/<tab>`.
- `/quick-tasks/N` redirects to the session address. The Quick Tasks list keeps its side pane for quick tasks; a developer session's row opens its session page.
- The Sessions list also shows quick tasks (a task with no project).
- Sessions list, web and phone: "Only my sessions" (off) became "Show all sessions" (off), so the list starts on your own sessions.
- "Add to project" and bulk "Assign to project" reuse the session's record. A session's record cannot move to another app.

Migration, once after deploy: `npx convex run dataMigrations:b1SessionRecords --prod`
