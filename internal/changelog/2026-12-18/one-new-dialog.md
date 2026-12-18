# One New dialog for sessions and tasks

## Before
- There were two ways to start work. The new-session page (`/sessions`, `NewSessionComposer`) called `chats.start`. The board's New Task modal (`QuickTaskModal`) called `createQuickTask` / `activateDraft`.
- The phone had the same split: `session/new` and `session/prompt`.

## After
- One New dialog, mounted once in the app shell and opened through the URL (`?new=1`, `?new=<draftId>`, `newRepo`, `stackOn` / `stackBase`): `lib/components/new-work/`.
- It opens from the sessions sidebar "+ New", the "+" on each repo group, the tab strip, Spotlight, "Stack new session" on a PR, board draft cards and the `newQuickTask` shortcut (now named "New"), from every page.
- The buttons decide what it makes: "Run now" starts a session and opens its chat; "Save to board" files a task; with a schedule, one "Schedule" button. Stacking on a PR hides "Save to board" (`newWorkButtons`, `@eva/shared/newWork`).
- One backend mutation, `agentTasks.submitNewWork`. "Run now" without a project goes through `createSession`, whose task record now keeps priority and labels. A loaded draft is deleted once its session starts.
- The app chip is `CodebasesPicker` (app plus linked codebases), moved into the dialog.
- `/sessions` with no session open shows "Select a codebase": one card per app, and each card opens the New dialog on that app. The new-session page, its localStorage draft and the board's "New Task" button are gone.
- The phone has one New screen (`app/session/new.tsx`) with the same buttons and mutation.

## Decisions
- "Run now" starts a session (plain first message), not a task-mode run, so it behaves like the old new-session page. A task saved to the board still runs in task mode later.
- A run in a project stays a project task, which the project's scheduler runs.
- Server drafts for both shapes; the old per-browser session draft is dropped.
- Rejected: keeping the inline composer on `/sessions` (two entry points).
