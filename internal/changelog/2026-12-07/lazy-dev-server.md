## Dev server starts on demand, not with the sandbox - 2026-12-07

- Sandbox start (new, reuse and soft-keep paths in `prepareSessionSandboxInternal`) no longer calls `launchPreviewDevServer`. Linked repo dev servers still start with the sandbox.
- The dev server now starts through `ensureSessionPreviewServices` when a preview URL is requested: the Preview or Designs tab, the `/p/` preview link, or MCP `get_preview_url`.
- `useSandboxPreview` polls only while the rail is expanded on Preview or Designs (`previewOpen`, computed in `useSandboxRail`). Leaving the tab pauses polling and keeps the loaded iframe.
- MCP `restart_dev_server` is now `start_dev_server`. It skips a port that already listens (`alreadyRunning: true`); `restart: true` frees the port and relaunches.
- Agent prompt, `eva-capture` and `eva-design` skills tell agents to call `start_dev_server` before they curl or browse the app.
