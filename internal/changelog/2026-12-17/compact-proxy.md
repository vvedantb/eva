# Send less code for live previews

- Minify the proxy and its injected scripts for both preview modes. Compress the proxy upload and the activity script.
- Reuse the verified user on each request for activity tracking. Keep the session and one-time grant checks.
- Run pnpm build:preview-proxy in packages/backend after editing the proxy template. Eva uses the readable source if the generated version is stale.
