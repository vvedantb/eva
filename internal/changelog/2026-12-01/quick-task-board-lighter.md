# Quick Tasks board: one task menu, cards only in view, smaller rows, hover prefetch

- `useBoardTaskMenu` gives the board and the list one right-click menu, one kebab dropdown and one set of Archive and Move dialogs, for the task last opened. Cards carry `data-task-id` and no longer mount menu roots, mutation hooks or dialogs of their own. A right-click away from a card still gets the browser menu; draft rows keep their own menus.
- A kanban column renders its cards once it comes within 64 px of the board's visible area (`IntersectionObserver` on the column's scroll box). Columns off to the side show their header and count only.
- `listQuickTaskPage` rows carry `descriptionPreview` (280 characters, what the hover card shows) instead of the full description, about half of a task's bytes.
- `/projects` and `/quick-tasks` warm their queries in the route loader, which the router runs when the pointer rests on a rail tile. `quickTaskFirstQueries` and `pageArgs` build the same args the page subscribes with; `appFilterApps` and `initialAppFilterValue` read the app filter the way `useAppFilter` does.
