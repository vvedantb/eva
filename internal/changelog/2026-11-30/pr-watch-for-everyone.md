# Pull request watch is on for everyone

- Retired the `prWatch` experimental flag. Every chat's new PRs are watched, the agent always has `watch_pull_request` / `unwatch_pull_request`, and the prompt always explains the watch. Teammates' tasks and sessions now get it too.
- `experimentalFlagsFields.prWatch` stays, marked retired, so stored user rows still validate.
