# Turn the PR watch on and off from the UI

- New `pullRequests.setWatch` replaces `stopWatch`: it turns the watch on (`startPullRequestWatch`, open or draft PRs only) or off.
- Every PR menu (web "…" menus, the View PR chip, the phone's PR sheet) has "Watch for updates" / "Stop watching". The Review pane eye is now an on/off toggle on each open PR. The View PR chip shows an eye while any of the chat's PRs is watched.
- Labels and the error toast live in `@eva/shared` (`prWatchActionLabel`, `prWatchErrorMessage`).
