# Pull requests are watched from the moment they open

- With the `prWatch` flag on, `recordPullRequest` starts a watch on every new live PR it links to a chat: Eva's own PR and the ones the agent opens on a chat branch. The agent no longer has to call `watch_pull_request`; it now only restarts a watch that ended.
- `startPullRequestWatch` and `activePrChat` in `_pullRequests/store.ts` replace the copies in `watch.ts`.
