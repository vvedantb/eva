# Convert the draft quick tasks that B11 skipped

`quickTasksToSessions` skipped drafts. On 15 December 2026, 10 draft quick tasks in prod (sessions 1, 84, 102, 103, 120, 121, 123, 260, 703 and 704) still had task-owned sessions. After the cleanup removed the old-shape readers, they dropped out of the Sessions list.

- New migration `dataMigrations:draftQuickTasksToSessions`. It runs `taskLeavesProject` on each live draft with no project that is not yet a session. The session becomes standalone, the task gets `origin: "session"`, and PR rows, docs, artifacts and log entries move to the session. It is safe to re-run.
- Run after deploy: `npx convex run dataMigrations:draftQuickTasksToSessions --prod`
