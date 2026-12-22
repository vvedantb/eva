# Usage merged into Stats

## Before

- Stats (rail, every app or one) showed delivery: PRs, tasks, time saved.
- Settings → Usage (one app only) showed spend, tokens and the completion ledger.

## After

- Stats has four tabs on web and phone: Impact, Usage, By type and By project. The app filter and range apply to all of them, so "All apps" spend now exists.
- The range adds "Last 24 hours" to every tab.
- Usage adds "Cost per merged PR": all spend in the range divided by PRs merged (from `analytics.getImpactStats`).
- `usage.summary`, `logs.list` (was `logs.listByRepo`) and `logs.listByProject` take `repoIds`. `accessibleRepoIds` moved to `convex/functions.ts`.
- Settings → Usage is gone. `/owner/repo/settings/logs` redirects to `/stats?app=<id>&view=usage` (`type` and `project` views map across). The phone's Settings → Usage screen is removed.

## Decisions

- Ledger views are top-level tabs, not a nested toggle under Usage: one URL param (`view`), no nested state.
- Anyone who can see Stats can see spend; the user accepted this.
