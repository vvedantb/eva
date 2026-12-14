# Project page: fixed "Project" tab before the Eva chat tab

- Web: the chat tab row on a project page starts with two fixed tabs, Project then Eva, then the task tabs and `+`. They cannot be closed or moved.
- Project shows the overview (title, context, progress chart, summary, fields) at full width under the tab row. Its URL stays `/projects/$numId/overview`; the index route stays Eva.
- The header Project/Sandbox segmented tabs are gone (`ProjectMainTabs`, `PROJECT_MAIN_TABS`, the `TabsTransition` view switch).
- The coordinator stays mounted in a hidden `<Activity>` while Project or a task page shows, so Eva's chat and rail keep their state. Eva returns to the rail tab it left.
- A task's full page shows the same tab row, with no tab selected.
- The unread dot moved to the Eva tab (`ChatTab` `unread`). The sandbox status dot is dropped: the header Start/Stop button already shows the state, as on sessions and quick tasks.
- `useProjectTaskTabs` takes the `ProjectView` (`overview` | `coordinator` | `task`) and adds `selectOverview`, which keeps `?tasks=`.
- Phone: the project segments read Project | Eva | Documents | Replies (Eva was "Sandbox"). Labels and order come from `PROJECT_FIXED_TAB_LABEL` in `@eva/shared/projectView`.
- The project page has no top bar now. The breadcrumb, "⋯" menu and Start/Stop button sit in a `ChatHeaderRow` at the top of the chat column, above the tab row, as on a session page. The sandbox side panel (Tasks, Replies, …) takes the full height. On Project and a task's full page, the same header spans the full width.
- The tab row (Project, Eva, task tabs) now uses the UI kit's `Tabs` / `TabsList` / `TabsTrigger` with the default pills variant (`size="sm"`). A task tab's ✕ is a sibling button over the pill's right end, as a button cannot sit inside the trigger. The custom `ChatTabs.tsx` pills are deleted; only project pages used them.
- The tab row uses the kit's default tab size (14px text, 30px pills); the ✕ is 24px and `+` 32px to match. The Eva tab leads with `IconEva` (16px).
