# B1 follow-ups: direct links, record status on hover, PRs on records, required task record

- Inbox, Needs you, notifications, search and phone chat links to a quick task open `/sessions/N` directly (`taskHref`), not through the `/quick-tasks/N` redirect. A project's task keeps its link.
- The session hover card in the sidebar shows the session's record status (In progress, Code review, Done…), read on hover by `sessions.recordStatus`.
- A standalone session's PR summary (`prUrl`, `prState`, `prCount`) is copied onto its task record on every PR write (`mirrorSessionPrSummary`), so its Board card shows the PR. The PR rows stay on the session.
- `sessions.owner.taskId` is required for standalone sessions. `createSession` inserts the record first (`insertSessionTask`). The B1 migrations are gone.
- Session records carry `origin: "session"`. Search, `list_entities` and Needs you skip them, so a session no longer shows twice there.

Migration, once after the backend deploy: `npx convex run dataMigrations:run '{fn: "dataMigrations:sessionRecordFields"}' --prod`
