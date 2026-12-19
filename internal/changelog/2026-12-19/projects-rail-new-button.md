# Projects: "New" moves to the rail, the new project modal glows, and New dialogs remember the app

## Before
- The Projects page header had a "New Project" button. The Projects rail had no top-level "New" button, unlike the Sessions rail.
- The New session dialog forgot the app picked in it: closing cleared `newRepo`, so the next open fell back to the app filter or the first app.
- The new project modal was plain. The new session modal had the `EvaAurora` glow.

## After
- The Projects rail shows a pinned "New" button above Board and Timeline, the same button as the Sessions rail (`SidebarPanelPinned`). The page header button is gone. The empty state keeps "Create Project".
- `NewProjectDialog` holds the app picker and draft, so the rail and the Projects page share one launcher.
- The Projects rail spacing matches Sessions: title inset `pl-0.5` (`SidebarPanelHeader`) and row gap `space-y-0.5` (`GlobalProjectsSidebar`).
- Every rail list row uses the Sessions row layout: `sidebarNavLinkClass` pads with `SESSIONS_ROW_X` (was `px-4`), and the Automations dot, Testing doc icon and Reviews PR icon sit in `SESSIONS_LEADING_SLOT`, so titles line up with "Show more" and session rows. The unused `collapsed` argument is gone.
- `NewProjectModal` (web) and the phone's New Project screen show the same `EvaAurora` glow as the new session modal.
- The New session and New project dialogs open on the app last picked in either (`useLastPickedApp`, localStorage), like the phone app's `rememberRepo`. Order: the link's app, then the last picked app, then the app filter's app, then the first app.
