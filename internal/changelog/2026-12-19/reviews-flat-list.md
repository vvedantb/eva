# Reviews: one flat list of pull requests with the app on each row

## Before
- The Reviews rail grouped pull requests by GitHub repo (`ReviewsRepoGroup`), loaded each group only when open, and showed a few rows per group behind "Show more".
- Each row started with a PR icon: green for open, grey for draft or closed.

## After
- The rail shows every GitHub repo's pull requests in one list, most recently updated first (`ReviewsSidebarList`). Apps of one monorepo share their PRs, so each GitHub repo is loaded once and its rows show the repo's primary app.
- Each row starts with the app's logo, and the meta line starts with the app name before the PR number (`ReviewsSidebarRow`). A draft or closed PR's title is muted in place of the grey icon.
- If one repo's PRs fail to load, the list still shows the others, with one error line and Retry above them.
- The Open, Closed and All tabs are unchanged.
