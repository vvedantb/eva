# Merged tasks settle back to launched

- Eva no longer opens a second PR on a task branch whose PR already merged. This duplicate draft kept finished tasks "In review" and showed "Needs you".
- A turn that starts in a task chat after its PR merged (a queued message, a PR watch wake-up) moves the task to a new branch from the latest main first. The follow-up then gets its own new PR.
- One rule closes a task on its PRs: when every PR is merged or closed and no turn is open or queued, the task returns to Done (launched). The rule runs when a PR closes and at the end of each task turn, so a PR merged mid-turn settles when the turn ends.
- Data fix `dataMigrations:closeSpentBranchPrs` closes any duplicate draft still open and points each task back at its merged PR. It skips tasks with a turn open or queued. The four duplicates (#1793, #1796, #1799, #1804) are already closed.
