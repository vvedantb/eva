# Quick Tasks: one entry animation, cards at once, cached revisits

- The board no longer fades in twice. Loading a column's next page pinned page 1's end cursor, which gave page 1 new query args, so it read as "loading" and the whole board went back to the spinner. `usePagedColumns` now keeps a page's last result until the pinned read arrives.
- `AppRepoScope` takes the app row the page already holds (`githubRepos.list`), so cards render on the first pass. Before, each card waited for its own `githubRepos.getByOwnerAndName` and rendered nothing.
- `usePagedColumns` and `useQuickTaskColumns` read through the `convex-helpers` query cache, so going back to Quick Tasks (or Today) shows the board with no new queries. The phone app mounts `QueryCacheProvider` (`@eva/shared/queryCache`) at its root for the same reason.
- The loading spinner leaves at once instead of fading for 200 ms before the board can enter.
