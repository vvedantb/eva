# Fix red main

## Before
- A failed CI run on `main` started nothing: Eva only reacted to failures on open PRs.
- 12 of the last 25 `main` runs had failed, and a person had to notice.

## After
- "Fix red main" in the Automations Hub reacts to a failed check suite on the default branch.
- It runs the failed GitHub Actions jobs once more. If they fail again, it starts one fix session, which opens a PR.
- "Merge safe fixes automatically" (off by default) merges that PR when its checks pass and Eva's review has no open findings.
- After two fixes in a day for the same check, Eva stops and notifies the automation's owner.

## Research
- At least 3 of the 12 failures were a Java download in the release job, so a re-run comes before an agent.
- Merges land faster than CI finishes, and newer runs get cancelled. Each check therefore counts by its newest commit with a result (`judgeBranchCi`).
- The GitHub App has `actions: write`, which the re-run needs. It does not subscribe to `status` events.

## Decisions
- Eva's backend merges, not the agent, and only at the commit that passed. GitHub's own auto-merge is off here and would wait for an approval.
- A person merges changes to the schema, migrations, CI, checks and their limits, and removed or skipped tests. Otherwise an agent could turn `main` green by raising a limit.
- `mergeRisk` was not reused as the gate: it also stops auth and dependency fixes. Only its path patterns are shared.
- Only the branch head is re-run. An old commit's release job could publish old code as a newer version.
- A failed commit must be on the branch, because a fork's `main` has the same name.
- A PR that Eva may merge is checked again every 5 minutes while a check is pending, because Vercel statuses send Eva no event.

## Follow-ups
- Install the automation and switch the setting on after this deploys.
- "Fix failed deploys" needs the `status` event, which the App's public record does not list.
