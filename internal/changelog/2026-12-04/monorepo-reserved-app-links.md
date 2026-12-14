# Monorepo apps named like a repo page open the app

- An app whose folder is named like a repo section (`apps/docs`, `apps/settings`, `apps/stats`…) now links as `/owner/repo--app`. Before, `/owner/repo/docs` opened the repo's Docs page, not the app.
- All other apps keep the `/owner/repo/app` form.
- The section list is now one `REPO_SECTIONS` set in `@eva/shared/repoPath`, used by `repoBasePath`, the web URL rewrite and the sidebar.
- Old links already stored in slash form for such apps still open the section.
