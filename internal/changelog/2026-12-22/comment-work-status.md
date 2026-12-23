# Preview comments show how far the work is, and waiting briefs run together

## Before
- A project comment stopped showing "working" when the coordinator replied, long before the fix was in the preview.
- A busy session ran each waiting coordinator brief as its own turn and PR, so small fixes queued behind each other.
- `restart_project_preview` could cancel a pull and leave the preview on an old commit, marked ready.

## After
- A comment sent to a session shows Queued, Building, In review, Merged or In preview, on web, phone and direct preview links.
- When a session's turn ends, all its waiting briefs run in one turn, and the later brief wins a conflict.
- A preview restart also pulls the project branch.

## Decisions
- The stage is stored on `previewCommentTasks` and moves on real events: task turn opened, PR merged, preview synced.
- A person's message, or a brief for another model or account, ends a group of briefs, so order is kept.
- Comments sent before this change show no stage.
