# Project pages: nested routes, no tab query params

## Before
- Eva's chat was `/projects/P/sandbox/<panel>`, the Details tab `/projects/P/overview`.
- The open task tabs were `?tasks=510,511` on every project URL.

## After
- `/projects/P` redirects to `/projects/P/eva` (Eva's chat). A side panel is a nested path: `/projects/P/eva/tasks`, `/eva/documents`, `/eva/review/diffs/unified`, ….
- `/projects/P/details` is the Details tab.
- `/projects/P/T` is a task tab; `/projects/P/T/<panel>` adds a side panel, named without the `task-` prefix (`/tasks`, `/preview`, `/browser`, `/files`, `/agents`). Review is the bare task URL.
- The open task tabs are a per-project list in local storage (`eva:project-task-tabs:<projectId>`, `useLocalStorage`, as the closed session tabs), not URL state. The selected task is always the path.
- Old URLs redirect: `/overview` → `/details`, `/sandbox/…` → `/eva/…`, `?task=T` → `/projects/P/T`, `?tasks=` is dropped, `/P/T/task-preview` → `/P/T/preview`, `/P/T/review` and `/P/T/activity` → `/P/T`.
- `@eva/shared` builds every project link: `projectEvaPath`, `projectEvaHref`, `projectDetailsPath`, `projectTaskPath`, `projectTaskHref`. Backend notifications (reply threads included), the owned-session page link and the MCP preview path use them.
- The Details tab's progress chart opens a task with the open-task-tab action, not a hand-built URL.

## Decisions
- Panel-only query params that already existed stay (`?file=`, `?thread=`, `?panelItem=`, `?diffFile=`, `?message=`): they belong to shared panels used by sessions and quick tasks too.
- An old `?tasks=` list is dropped on redirect, not copied into local storage: the redirect runs before the page knows the project id the list is keyed by.
- `/projects/P` stays the entity URL backend and MCP `path` values return; it redirects to `/eva`.
- The route tree was regenerated with `@tanstack/router-generator` (the Vite plugin's generator), same config as `vite.config.ts`.
