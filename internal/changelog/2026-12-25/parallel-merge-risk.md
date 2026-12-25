# Report-only automations work on two PRs at once

## Before
- An event automation ran once at a time. A run on one PR waited for a run on any other PR and checked again every 2 minutes.

## After
- A report-only event automation can work on two PRs at once. A second run on the same PR still waits, and so does a third PR. A scheduled or Run Now run still blocks report runs on PRs.
- Automations that change code, mentions, Run Now, schedules and events with no target page work as before.

## Decisions
- The limit is two (`MAX_PARALLEL_READ_ONLY_RUNS`). In a replay of 137 runs, two already removed most of the wait, and more would use a shared Claude account's limit faster.
- The check reads active runs only. `hasRunInFlightOnTarget` reads every past run of the PR.
