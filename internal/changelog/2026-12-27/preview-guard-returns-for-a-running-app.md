# An agent gets the login guard back when the app already runs

- An app on port 3000 is reached through Eva's preview proxy, which asks for an Eva login. When the proxy had stopped while the app still ran, `start_dev_server` answered "already running", and `http://localhost:3000` gave the agent no answer until a person opened the preview.
- `startDevServer` in `mcp/chatSelfNodeActions.ts` now calls `guardAppPort` in that case too. A proxy that still runs is left alone.
