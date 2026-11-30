# Documents, Reviews and Testing Arena move to the rail, grouped by repo

- The rail has Documents, Reviews and Testing Arena tiles above Automations on every page. They open `/docs`, `/reviews` and `/testing-arena`.
- Each section lists every app as a collapsible group, like Sessions. The app in the URL starts open; other groups remember the user's choice. Rows cap at the Sessions "rows per app" setting, with Show more.
- A group's body unmounts while collapsed, so its Convex query (Documents, Testing Arena) or GitHub call (Reviews) runs only for open groups.
- `+` (new document) and Test all moved from the panel header to each group header. The `ContextSidebarHeaderAction` slot had no other users, so it is gone.
- `RepoSectionGroup` is the shared group header for Sessions and the three new sections. `railSectionFromPath` in `sidebarPanelState` picks the panel; `ContextSidebarMode` is now only `main` or `settings`.
- The repo sidebar loses its "Test" group. Switching apps from a rail section lands on the app root, as it does from Sessions.
- Reviews groups by GitHub repo, not by app: PRs belong to the repo, so a monorepo's apps share one group. Its header shows each app's logo and the repo name; PR links open under the root app when there is one.
