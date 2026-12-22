# Quick Tasks in the rail; the app sidebar is gone

- The rail has a Quick Tasks tile that opens `/quick-tasks`, with no side panel and the shared app filter. The old `/owner/repo/quick-tasks` redirects to `/quick-tasks?app=<id>`; task pages keep their addresses. The tile's live badge sums quick tasks with a live sandbox across apps (it was per app in the sidebar).
- "All apps" is one merged board and list: tasks, drafts and projects load per app with `usePerAppRows` and join. Each card shows its app and renders inside its own app's context (`AppRepoScope`), so its menu and dialogs (archive, move, status) work unchanged.
- Select mode, bulk actions, Run All and Linear import act on one app, so they show once an app is picked. New Task on "All apps" has an app picker in the dialog.
- The board, list, `KanbanBoard` and `useQuickTaskBoardActions` take a `TaskPlacement` (apps, link, app tag, card scope, scroll key) or read each task's `repoId` instead of the page's app.
- With Projects and Quick Tasks moved, the app sidebar had nothing left, so it is removed: the side panel now shows only for its lists (Sessions, Automations, Documents, Reviews, Testing Arena, Settings, Home). `RepoNavSections`, `ActiveTasksBadge`, `useSidebarRepoData` and `routeHasSidePanel` are deleted. The team banner image lived in that sidebar's header, so it no longer shows.
- `usePerAppRows` (shared per-app list loader) now also backs Projects.
