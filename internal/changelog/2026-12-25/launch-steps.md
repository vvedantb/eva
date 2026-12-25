# Start the agent runner sooner

## Before
- Each launch wrote its launch script only after the uploads and the CLI check had finished.
- Connector settings, the skill report token and the skill stubs were fetched one after another.

## After
- The launch script is written while the uploads run. Its private directory is still made first.
- The three lookups run together, before the launch lock.
- If an upload or the CLI check fails, Eva deletes the launch script, because it holds provider keys.

## Decisions
- The Codex login step stays on its own, because it can rotate the login.
- The old PID file is still removed just before the start, because the liveness check reads it.
