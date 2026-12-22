# Today moves to the rail with an app filter

- The rail has a Today tile (sunrise icon, as before) that opens `/today`, with no side panel. Its badge counts apps with unread standups. The repo sidebar loses its Today link, so `RepoTopNav` is gone.
- The page uses the same app filter as Stats ("All apps" by default). "All apps" shows every app's standups as one newest-first timeline, each post tagged with its app's logo and name. Opening the page marks the shown apps' standups read.
- No backend change: the page and the badge call the existing per-app `today.standupStatus` and `today.listStandups` with `useQueries`, so old phone builds keep working. `mergeStandupTimelines` in `@eva/shared` joins the lists, so the phone can reuse it.
- `/owner/repo/today` redirects to `/today?app=<id>`. The app filter moved to `lib/components/AppFilter.tsx` (`ALL_APPS`, `appFilterParser`), shared by Stats and Today.
