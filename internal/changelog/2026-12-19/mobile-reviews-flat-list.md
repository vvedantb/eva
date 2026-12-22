# Phone Reviews: one flat list of pull requests, as on the web

## Before
- The phone Reviews tab showed one repo's pull requests at a time, behind a repo picker.
- Each row started with the PR icon in its status colour.

## After
- The tab shows every GitHub repo's pull requests in one list, most recently updated first (`ReviewsSection`). Apps of one monorepo share their PRs, so each GitHub repo is loaded once and its rows open under the repo's primary app.
- Each row starts with the app's logo (`AppMark`, GitHub mark when there is no logo). The meta line reads PR icon in its status colour, PR number, author and time.
- If one repo's PRs fail to load, the list still shows the others, with one error line and Retry above them.
- `groupByGithubRepo` and `githubRepoPrimaryApp` move from the web's `repoGrouping` into `@eva/shared` (`repoTile.ts`), so both apps group repos the same way.
