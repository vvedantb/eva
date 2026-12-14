# Add a session to a project

- A session's menu (sidebar row and session header on web, long-press sheet on the phone) has "Add to project", listing the projects of the session's app. Picking one makes the session a task of that project and opens its task tab.
- The session keeps its chat, branch, sandbox and PR. A task is created in the project on the session's branch; the session's owner switches to it (`sessions.addToProject`, `_sessions/addToProject.ts`), its primary-repo PR rows and its Documents, Artifacts and Log entries move to the task, and Eva gets a one-line note.
- The task starts In progress (no PR or a draft), Code review (open PR) or Done (merged PR), never To do, so the scheduler never restarts finished work.
- A session in a linked-session group leaves it (a group left with one member dissolves).
- GitHub events on the old `eva/session-<id>` branch reach the task; an old `/sessions/N` link opens the task's tab.
- Only the session's creator (or an admin) can do it, not while a reply runs, and only into a live project in the same app.
