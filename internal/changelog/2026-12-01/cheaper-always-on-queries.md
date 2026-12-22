# Cheaper always-on queries: Needs you badge, mention list, sessions sidebar

- Convex sends a client's query results in one batch per update, so one slow subscription delays every other one. Three subscriptions that every session and quick-task page holds got slow from 25 November: the rail's Needs you badge (`needsYou.list`), the composer's mention list (`mentions.listData`) and the sessions sidebar (`sessions.list`).
- `needsYou.list` reads the caller's open-PR sessions through the new `sessions.by_user_and_pr_state` index, not 100 sessions per repo. Project tasks get full facts (`loadProjectTaskRows`, new `include` filter) only when they can need you: To Do, an open PR or an open ask. Results are the same.
- `mentions.listData` reads live standalone sessions through `by_repo_owner_deleted_and_archived_at`, not a scan past every task's work session. Archived sessions leave the picker, as archived tasks and projects already do.
- `sessions.list` checks unread state with point reads (`unreadLookupForList`), not every chat-read row the user has in the repo.
- The quick-tasks board no longer prewarms `getAllTasks` (548 KB in the Eva repo). The task route prewarms it, and hover preload runs that before a click.
- On a copy of production data, as one user: `needsYou.list` 902 → 398 documents (263 → 99 ms), `mentions.listData` 876 → 109 (305 → 42 ms), `sessions.list` 601 → 70 (96 → 51 ms).
- The load test seeds each started task's work session and run turns, and probes `needsYou.list` and `inbox.list`.
