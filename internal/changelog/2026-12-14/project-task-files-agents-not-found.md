# Project task tabs: Files and Agents panes, not-found state

## Before
- In a project task tab's chat, file links and the Agents link did nothing (the deleted task full page was their only home).
- `/projects/P/T` with a task number not in the project showed Eva's chat.

## After
- A file link in a task tab's chat (or a diff's "open in Files") opens the task's Files tab in the side panel at `/projects/P/T/task-files?file=…`.
- The Agents link opens the task's Agents tab (`/projects/P/T/task-agents`).
- Both reuse the quick task panel's panes: `SandboxRailPanes` with `LazyFilesPanel` and the task chat's agent roster.
- The task panel shows Files while the task's sandbox runs or a file link opened it; Agents shows only while open, as Replies does for a thread.
- A task number that is not in the project (or that the reader cannot open) shows the shared `EntityNotFound` state ("This task does not exist", Back to tasks) in the chat column. No tab is highlighted.
- Phone: no change. A task opens as its own chat screen, where file links already work, and there is no project-page fallback.

## Decisions
- Files and Agents are task tabs (`task-files`, `task-agents`) beside Preview, Browser and Review, with the session rail's icons and labels. Rejected: a new viewer surface.
- Agents is not an always-on tab: the task row has no agent count, and a tab that is usually empty adds noise.

## Follow-ups
- Simple view hides Files elsewhere; the task Files tab still shows there.
