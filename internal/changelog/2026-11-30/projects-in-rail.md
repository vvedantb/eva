# Projects in the rail, with a saved app filter

- The rail has a Projects tile that opens `/projects`, with no side panel. The repo sidebar loses its Projects link. The old `/owner/repo/projects` redirects to `/projects?app=<id>`; project pages keep their addresses, and the Projects tile stays lit on them.
- One app filter, saved in local storage (`useAppFilter`), is shared by Projects, Stats and Today. A `?app=` link overrides it for that visit; picking in the filter saves the choice and drops the override.
- "All apps" is one merged board: each app's `projects.list` and `projects.listStatusesForRepo` load with `useQueries` and join, so search, sort, counts and select-all work across apps. Each card shows its app (`AppTag`). No backend change, so old phone builds keep working.
- Board, list and timeline take a `ProjectPlacement` (per-project link, app tag, scroll key) instead of one app's base path. Archive, undo and timeline edits patch the right app's cached list via each project's `repoId`. `ProjectCard` and `useProjectMenu` take `repoId` instead of reading the page's app.
- New Project on this page renders inside `AppRepoScope` (a passive app context with no URL effects) and has an app picker in its bottom row. The typed brief survives switching app.
