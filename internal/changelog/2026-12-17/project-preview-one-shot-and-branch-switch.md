# Project preview: one-shot background commands, and older projects get a project branch

## Before
- The preview sync failed whenever a background command's process was gone. A one-shot setup command that exits 0 by design (`supabase start`) made the preview fail on every sync.
- Only new projects set `usesProjectBranch`. Older projects kept child-task PRs on the base branch, so the preview never got task changes, and nothing could switch them.

## After
- The background launcher (`backgroundLaunchLine`, used by `runBackgroundCommands` and the snapshot seed run) wraps each command in a small `bash -c` that writes its exit code to `/tmp/bg-<i>.exit`.
- The sync's health check skips a stopped command that exited 0. A non-zero exit, or no exit file (killed by a signal, or launched before this change), still fails the sync, with "exit N" or "exit unknown" and the log tail.
- `projects.switchToProjectBranch` (owner or team member, not archived) and the coordinator tool `use_project_branch` move an older project to `eva/project-<id>` and create the branch from the base when missing. Idempotent.
- The Details tab shows "Use project branch" on web and phone until the project uses its branch.
- The coordinator prompt for a project without a branch tells Eva to call `use_project_branch` before it starts the preview.

## Decisions
- No dev-port check in the sync: the preview dev server starts only when someone opens the link, so a port check would fail every sync.
- A wrapper, not an EXIT trap in the script: bash runs an EXIT trap on SIGTERM with status 0, so a killed daemon would read as a success.
- No confirm before the switch: the Details tab has no confirm pattern, and the switch is safe. Open PRs keep their base.

## Follow-ups
- A running preview launched before this change has no exit files. It needs one restart (Retry, or `restart_project_preview`) before a one-shot command reads as done.
