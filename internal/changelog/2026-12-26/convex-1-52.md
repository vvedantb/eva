# Convex 1.52.0 and convex-helpers 0.1.140

## Before

- Web, phone app and backend declared Convex `^1.40.0`.
- Web, backend, shared and the workspace override pinned convex-helpers `0.1.114`.

## After

- Web, phone app and backend declare Convex `^1.52.0`.
- Web, backend, shared and the workspace override pin convex-helpers `0.1.140`.
- Convex 1.50 throws when a scheduled mutation cancels itself. No `scheduler.cancel` call can do that, so no code changed.
- Web and phone Convex client overrides such as `watchQuery` and `mutation` also accept `FunctionReference_future`.
- `convex-test` moves to `0.0.76` for Convex 1.52 compatibility.
- The backend test preload no longer patches the `convex-test` scheduler delay, which 0.0.76 clamps itself.
- Two backend tests now match `convex-test` 0.0.76: ids that mention chips recognise, and alert dedupe time moved with `setSystemTime` from `bun:test`.
