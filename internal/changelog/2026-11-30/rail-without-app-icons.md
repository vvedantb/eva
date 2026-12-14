# The rail drops its app icons

- The rail no longer lists apps. Its middle now holds the cross-app pages (Projects, Quick Tasks, Documents, Reviews, Testing Arena, Stats, Today); every page picks its app with the shared app filter.
- Rename moved to Settings › App › Repository (a Name row that opens the existing `RepoLabelDialog`). It also stays on the Home and Teams app cards.
- The "Pick app 1–9" shortcut (was "Jump to app", Alt+1–9 by default, same id so custom bindings keep working) picks an app in the filter. On a filter page that is all; on an app's Settings it opens that app's Settings; elsewhere it opens Projects.
- `/owner/repo` (an app's old home, the new-session composer) redirects to `/projects?app=<id>`. New sessions start from Sessions.
- The per-app sandbox badges went with the icons, so `githubRepos.listActiveSandboxCounts` had no callers on web or phone and is deleted.
