# Benchmarks measure the base only when it matters

## Before
- Every benchmark job installed and measured the base commit first, then the pull request. That was 31 to 49 s of a 101 to 125 s job.

## After
- The pull request is measured first. `compare.mjs` measures the base only if some base result could make a metric fail.
- The base is checked out in place, so an unchanged lockfile needs no second full install.

## Decisions
- A timing fails only when it rises by more than 50 ms (3 ms for MCP and Reviews). A median at or under that floor cannot fail, so skipping the base loses nothing.
- The WebSocket payload is a fixed 670 bytes. It now has a fixed limit of 870 instead of 1500 and a base comparison.
