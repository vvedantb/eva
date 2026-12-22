# Project row menu in the Projects sidebar

- A right-click on a project row in the web Projects sidebar opens the project menu, as session rows do: Rename, Regenerate title, Project Lead, Open in new tab, Copy (title, link, branch name) and Archive. An archived project shows Open in new tab, Copy and Unarchive.
- Rename opens a "Rename project" dialog, the same as the session Rename dialog.
- Regenerate title writes a new project title from the project brief and the coordinator chat (`textGen.regenerateProjectTitle`). It also updates the coordinator session and the primary PR title.
- The phone project long-press sheet now offers Rename and Regenerate title too.
- Web and phone read one shared item list (`@eva/shared` `projectMenu.ts`), so the two menus cannot drift. The board card and the project header keep Edit details and the PR submenus.
- Not in the project menu: the session items Fork, Commit & push, Send for Review, Add to project and Group into project. Pin, delete and mark as read do not exist for projects or session rows.
