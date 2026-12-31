# Convex 1.52.0 and convex-helpers 0.1.140

## Before

- Web, phone app and backend declared Convex `^1.40.0`.
- Web, backend, shared and the workspace override pinned convex-helpers `0.1.114`.

## After

- Web, phone app and backend declare Convex `^1.52.0`.
- Web, backend, shared and the workspace override pin convex-helpers `0.1.140`.
- Convex 1.50 throws when a scheduled mutation cancels itself. No `scheduler.cancel` call can do that, so no code changed.
- Web and phone Convex client overrides such as `watchQuery` and `mutation` also accept `FunctionReference_future`.
- `convex-test` stays on `0.0.76`, which Convex 1.52 needs.
- `convex-test` 0.0.76 reads `Convex` syscalls from the running handler, so the payload benchmark's `readsOf` wraps `globalThis.Convex` instead of assigning to it.
- The payload benchmark's Inbox KiB limit rises from 17 to 22, as `convex-test` 0.0.76 pads test IDs to about 32 characters.
- `convex-test` 0.0.76 makes `fetch` an accessor that `spyOn` rejects, so tests use a shared `spyGlobalFetch` helper.
- The backend test preload no longer patches the `convex-test` scheduler delay, which 0.0.76 clamps itself.
- Two backend tests now match `convex-test` 0.0.76: ids that mention chips recognise, and alert dedupe time moved with `setSystemTime` from `bun:test`.
