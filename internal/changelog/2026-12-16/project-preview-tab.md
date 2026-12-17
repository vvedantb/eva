# Project Preview tab (web and phone)

- Each project page has a fixed Preview tab after Details and Eva. It shows the project preview: the project branch in its own sandbox (#80).
- Web: `/projects/P/preview` (new nested route; `projectPreviewPath`). Off or paused shows the sandbox asleep state with Start; starting or syncing a spinner; failed the last log lines with Retry; ready the sessions' `WebPreviewPanel` (URL bar, reload, device frames) on the preview session. Preview comments from it go to Eva's chat.
- Phone: a Preview segment (`?tab=preview`) with the same states; ready has "Open preview", which opens the preview sandbox's signed URL (`sandbox.getPreviewUrl`, as the web tab) in the in-app browser.
- Shared: `@eva/shared/projectPreview` maps the state to the tab's panel (`projectPreviewPanel`), its copy, and `projectPreviewCanStart` (no Start on a Done or deleted project). `SandboxAsleepState` takes an optional button label.
