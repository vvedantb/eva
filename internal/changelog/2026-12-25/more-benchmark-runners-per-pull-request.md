# More benchmark runners per pull request

## Before
- Three benchmark jobs ran per pull request. App start, link handoff, previews and the dev server shared one of them, and it was the slowest job in CI.

## After
- Six suites run on six runners: startup, handoff, previews, interactions, requests and builds. The 88 metrics and their limits are unchanged.

## Decisions
- Builds stay in one suite. Splitting them would add a runner for one job, and each pull request already uses more of the concurrent job limit.
