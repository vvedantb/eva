# Restart the preview proxy from the Preview menu

- The Preview ⋯ menu has "Restart preview proxy" in sessions, quick tasks and projects. It loads the latest Eva toolbar and comments UI. The app's dev server keeps running.
- Cause of the stale UI: the proxy fetches the comments UI once and keeps it in memory, and `SCRIPT_VERSION` does not cover that bundle. A comments-only deploy therefore never relaunched a running proxy.
- `sandbox.stopPreviewProxy` stops the proxy process. The preview load that follows finds no proxy and launches the current one, so there is one launch path.
- Web only: the phone app opens previews in the browser and has no preview toolbar.
