# Coordinator preview links open the project preview

## Before

- With idle pause on, `get_preview_url` from a project coordinator returned `/p/project/<id>`. The wake page resolves that kind to the coordinator's own sandbox, so users opened a different build from the Preview tab.
- The phone app's preview opener in a project chat built the same link.

## After

- `chatPreviewWakeKind` in `@eva/shared/previewWake` maps a project chat to `project-preview`. `get_preview_url` (`mcp/entityTools.ts`) and the phone `chatPreviewOpener` use it.
- The 18 December fix (b14c60693) swapped the sandbox behind `rawPreviewUrl` but left the wake link kind as `project`, and its test covered only the sandbox swap.
- `mcpEntityTools.test.ts` now resolves the project chat link through `sandboxWake.resolveTarget` and expects the project preview.
