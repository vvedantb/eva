# Project Preview tab starts like the session Preview tab

- Opening the Preview tab on the web or the phone wakes an off or paused preview by itself. The tab now uses the session tab's screens and labels: "Wake Eva up to preview your app", "Wake up Eva", "Starting...", "Waiting for sandbox...".
- On the web, `SandboxAutoWake` (with its 60 s cooldown) fires the start. `projectPreviewAutoStart` in `@eva/shared/projectPreview` gates it: tab shown, off or paused, project not Done or deleted, idle-pause on. A failed preview never auto-starts.
- The two preview labels moved to `@eva/shared` (`PREVIEW_ASLEEP_LABEL`, `PREVIEW_WAITING_LABEL`). The "Start" and "Starting preview" labels are gone.
