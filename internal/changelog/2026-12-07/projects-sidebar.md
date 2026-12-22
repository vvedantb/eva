# Projects sidebar: List | Board

- The rail's Projects item opens a sidebar with a List | Board switch, like Sessions. The choice is saved per device (`eva:projects-rail-view`) and the rail opens the view used last.
- List (`/projects`): every app you can open as a collapsible group of flat project rows. A row shows a working or awaiting-answer mark, the title, an unread dot, and "N need you" or the project's stage. "+" on a group opens New Project for that app.
- A Finished group at the bottom lists archived projects across apps, newest first. It becomes Done / Cancelled with B7.
- Board moved to `/projects/board`; old per-app `/owner/repo/projects` links, the app hotkeys and the full-height layout point there.
- The sidebar stays open on a project's page, so you can switch projects without going back.
- Shared `@eva/shared/railView` (was `sessionsRailView`) and web `RailViewTabs`, `useRailView`, `railViewPaths` now serve Sessions and Projects.
