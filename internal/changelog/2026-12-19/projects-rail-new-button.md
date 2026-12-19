# Projects: "New" moves to the rail, and the new project modal glows

## Before
- The Projects page header had a "New Project" button. The Projects rail had no top-level "New" button, unlike the Sessions rail.
- The new project modal was plain. The new session modal had the `EvaAurora` glow.

## After
- The Projects rail shows a pinned "New" button above Board and Timeline, the same button as the Sessions rail (`SidebarPanelPinned`). The page header button is gone. The empty state keeps "Create Project".
- `NewProjectDialog` holds the app picker and draft, so the rail and the Projects page share one launcher. It starts on the app filter's app, else the first app.
- The Projects rail spacing matches Sessions: title inset `pl-0.5` (`SidebarPanelHeader`), row padding `SESSIONS_ROW_X` and row gap `space-y-0.5` (`GlobalProjectsSidebar`).
- `NewProjectModal` (web) and the phone's New Project screen show the same `EvaAurora` glow as the new session modal.
