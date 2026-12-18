# Project Preview tab starts the preview by itself

- Opening the Preview tab on the web or the phone now starts an off or paused preview. The tab shows a "Starting preview" spinner instead of Start.
- `projectPreviewAutoStart` in `@eva/shared/projectPreview` decides: tab shown, state off or paused, project not Done or deleted, idle-pause setting on. A failed preview keeps Retry.
