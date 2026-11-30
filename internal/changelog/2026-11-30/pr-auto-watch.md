# Pull requests are watched from the moment they open

- With the `prWatch` flag on, `recordPullRequest` starts a watch on every new live PR it links to a chat: Eva's own PR and the ones the agent opens on a chat branch. The agent no longer has to call `watch_pull_request`; it now only restarts a watch that ended.
- `startPullRequestWatch` and `activePrChat` in `_pullRequests/store.ts` replace the copies in `watch.ts`.
- Bot comments now wake the watch: review bots such as Codex and Eva automation run comments. Automation comments carry `AUTOMATION_COMMENT_MARKER`, since the agent posts as the same GitHub App and must not wake itself.
- The wake message tells the agent to check each comment first. It fixes confirmed bugs, asks the user about design suggestions and replies to wrong claims.
- New `botWakes` cap: 10 wakes with bot comments and none from a person end the watch, so a bot and the agent cannot wake each other on every push.
