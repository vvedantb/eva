# Start the agent runner sooner

## Before
- Each launch wrote its launch script only after the uploads and the CLI check had finished.
- Connector settings, the skill report token and the skill stubs were fetched one after another.

## After
- The launch script's private directory is made while the uploads run.
- The three lookups run together, before the launch lock.

## Decisions
- The launch script is still written last. It holds provider keys, so it must not wait on disk during a CLI install.
- The Codex login step stays on its own, because it can rotate the login.
- The old PID file is still removed just before the start, because the liveness check reads it.
