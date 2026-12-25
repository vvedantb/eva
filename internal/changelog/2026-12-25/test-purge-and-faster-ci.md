# Test purge and faster CI

## Before

- About 1 in 20 tests repeated another test, pinned a constant or covered dead code.
- `bun test` in `packages/backend` without `--isolate` reported 61 false failures, because the files share one process.
- The benchmark jobs set the CI wall time. Each installed the base commit from scratch beside this commit, and all the browser work ran in two jobs.
- The startup benchmark also timed file writes and Git, so a slow runner disk failed pull requests.

## After

- The junk tests and five functions that only tests called are gone. No test that caught a bug in the last 30 days was removed.
- A backend run that shares one process stops at once and names the right command.
- Each benchmark job checks the base out in place, so one `node_modules` serves both commits. The browser work is split over three jobs: `startup`, `interactions` and `runtime`. Sample counts and limits are the same.
- The disk and Git timings are gone. The APK budget and benchmark report tests run in the Check job.

## Decisions

- Each suite still measures both commits on the same runner. A cached base result is faster but fails on runner speed.
- The benchmarks still run on every pull request. Skipping them by path would help fewer than 1 in 5.
