## Rail: Projects live badge follows "Show all projects" - 2026-12-14

- The green Projects badge in the far-left rail now counts only the projects the Projects list shows. With "Show all projects" off, it counts only awake projects you created or lead. With it on, it counts all awake projects, as before.
- `projects.countSandboxProjects` is replaced by `projects.listAwakeProjectOwners({ repoId })`. It returns `{ userId, projectLead }` for each unarchived project whose sandbox is `active` or `starting`.
- `RepoRail` loads it per app with `usePerAppRows` and applies the shared `filterProjectsOwnedBy`, the same rule as the list. Reason: the setting lives in local storage on the client, so the client filters; a backend `showAll` arg would need the current user and a copy of the rule.
- The badge now waits until every app has loaded, instead of showing a partial sum.
- The phone has no Projects badge, so the phone has no change.
