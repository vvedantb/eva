# Project preview sandbox

- Each project can run one preview: a hidden session with the new owner kind `projectPreview` that runs the project branch (`eva/project-<id>`) in its own sandbox, apart from the coordinator and task sandboxes. It runs the repo's startup and background commands, runs no agent, pauses when idle and gets a read-only GitHub token.
- Every preview start, and every GitHub push to the project branch while it runs (`githubWebhook.handlePushToProjectBranch`), ends in a sync: fetch, check out `origin/<branch>`, install changed dependencies, relaunch background commands when the commit moved, then check the daemons still run (`_projects/previewSync.ts`).
- The sync result is one union on `projects.preview` (syncing, ready, failed with the last log lines). A failed sync or a late start failure wakes the coordinator (`preview_failed`). `@eva/shared/projectPreview` joins it with the session status into `off | paused | starting | syncing | ready | failed`.
- Coordinator-only MCP tools: `start_project_preview`, `run_project_preview_command`, `get_project_preview_logs`, `restart_project_preview`. Eva runs no migration on a sync; the coordinator decides.
- For the Preview tab (#81): `projects.getPreview`, `projects.startPreview`, `projects.getPreviewUrl`.
- Sessions index `by_owner_project` became `by_owner_kind_and_project` so a project's coordinator and preview sessions stay apart. A Done or deleted project stops its preview.
