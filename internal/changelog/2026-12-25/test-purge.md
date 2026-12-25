# Test purge

## Before

- About 1 in 20 tests repeated another test, pinned a constant or covered dead code.
- `bun test` in `packages/backend` without `--isolate` reported 61 false failures, because the files share one process.
- The startup benchmark also timed file writes and Git, so a slow runner disk failed pull requests.

## After

- The junk tests and five functions that only tests called are gone. No test that caught a bug in the last 30 days was removed.
- A backend run that shares one process stops at once and names the right command.
- The disk and Git timings are gone.
