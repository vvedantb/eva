# A project is Done only when a person marks it

- A project shows Done only after a person marks it Done. A project whose tasks all finished stays In Progress, so open follow-ups stay visible.
- The project menu has "Mark as Done", or "Reopen" on a Done project. It is on the web sidebar right-click menu, the board card menu and the project header "…" menu. On the phone it is in the long-press sheet and the project header "…" sheet.
- A new task in a Done project reopens it. This covers new tasks, drafts, tasks moved into the project and sessions added to it.
- The web projects sidebar List hides Done projects. The Board and the projects page still show them.
- The phone projects list hides Done at first. The Phases filter shows Done again.
- Backend: new `projects.completedAt` field and `projects.setCompleted` mutation. `projectStatus` and `projectStatusFromRows` now take `completedAt`. The stage rule is `projectStage` in `@eva/shared/projectStatus`. No data migration: existing projects show To Do or In Progress until a person marks them Done.
