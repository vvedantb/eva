# Quick tasks merge into sessions

## Before
- Two kinds of `/sessions/N`: a developer session (`owner.kind = "standalone"`) opened the session page; a quick task (`owner.kind = "task"`, no project) opened the quick task layout with a Task | Sandbox switch.
- Quick tasks had their own page (`/quick-tasks`), nav entry, list, split pane and bulk bar, and their PR rows were owned by the task.
- A merged developer session stayed live until someone pressed Mark as Done; its chat showed a "PR merged · Mark as Done" chip.

## After
- A quick task is a session: owner `{ kind: "standalone", taskId }`, the task is its record (`origin: "session"`). Creating one (Board, phone, MCP `create_task` without a project, automations, evaluations, Linear import) inserts a standalone session (`insertWorkSession`); saving without Run keeps it To do, with no sandbox. Project tasks are unchanged.
- Every standalone session page has the Task | Sandbox switch (web `SessionTaskPage`, phone chat screen). `/sessions/N` opens on Task in Draft or To do, else on Sandbox.
- The Quick Tasks page, nav entry and phone section are gone; the Sessions Board stays. `/quick-tasks/N[/…]` redirects to the session (`sessionPageByNumId`), a project task to its project, anything else to the Board.
- Settle rule A for every session: once all its PRs are merged or closed (and no run is pending), its task goes Done (Cancelled if none merged) and the session retires (sandbox stop, 48h delete). The settled inbox item stays. The Mark as Done chip is gone; Mark as Done in the menu stays; a message still reopens, and a reopened session whose PR merged moves to a fresh branch for a new PR.
- One reader per question, both owner shapes: `loadSessionTask`, `sessionWorkEntityId` (`_sessions/owner.ts`), `taskPrOwner` (`_pullRequests/store.ts`). Old `eva/task-<id>` branches resolve to the session.
- Removed: `agentTasks.countSandboxTasks`, `settledPrLabel`.

## Deploy order
1. Deploy backend, web and phone together (old phone builds lose the Quick Tasks screen).
2. Run B10's migration first: `npx convex run dataMigrations:runCommentsToReplies --prod`
3. Then: `npx convex run dataMigrations:quickTasksToSessions --prod`
4. When step 2 has finished: `npx convex run dataMigrations:runClearCommentData --prod`. It deletes the moved task comments, every doc comment, the notifications and drafts that still name a comment, and unsets `docs.pendingAgentCommentIds`, so the cleanup PR can drop the tables and fields.

The migration (`quickTaskToSession`, safe to re-run: converted tasks have `origin: "session"`) flips each quick task's session to standalone, sets `origin`, moves its task-owned PR rows and its chat's docs, artifacts and log entries to the session, gives a live quick task with no session one (no sandbox), and deletes a deleted task's session with it. Drafts and project tasks are skipped.

## Follow-ups (cleanup PR, after the migration ran)
- Remove the old-shape readers: `isOldQuickTaskSession` and its callers (`_sessions/quickTaskSession.ts`, `filterListedSessions`), the task-owner branch of `taskPrOwner`, the web/phone `owner.kind === "task"` fallback via `sessionTaskId`, and the migration. Drop B10's comment tables.
