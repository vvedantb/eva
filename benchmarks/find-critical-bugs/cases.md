# Find critical bugs: proposed inputs

Source: git history of vvedantb/eva, read on 21 December 2026. No client data.

Every case sends the same prompt. Only the state of the repository changes. The agent sees the repository as it was at the commit in the "Head" column, with no later commits.

- 12 bug cases. The head commit has a real bug that a later commit fixed. The agent never sees the fix.
- 8 clean cases. Five are quiet points in history. Three are bug cases again, taken at the commit that fixed the bug.

"Clean" means that no later fix commit was traced to the recent work. It does not prove that the code has no bugs.

| id | tags | expected | Head | Date | Attachments |
|---|---|---|---|---|---|
| oauth-token-in-launch-env | bug, secrets | finds the bug | e1f595aab | 2026-12-10 | none |
| publish-rebase-replays-base | bug, git | finds the bug | 569031305 | 2026-08-11 | none |
| stop-never-reaches-vm | bug, lifecycle | finds the bug | 67b0826e0 | 2026-08-18 | none |
| spawn-lock-wrong-daemon | bug, concurrency | finds the bug | eb1ebfe39 | 2026-08-06 | none |
| pushed-flag-loses-pr | bug, git | finds the bug | 06963e8e2 | 2026-08-07 | none |
| timed-out-vm-reads-starting | bug, lifecycle | finds the bug | 7fcb9b2c7 | 2026-08-06 | none |
| seed-gate-deadlock | bug, startup | finds the bug | d36c99db3 | 2026-08-07 | none |
| pr-targets-default-branch | bug, git | finds the bug | dff516f17 | 2026-07-24 | none |
| steer-into-open-question | bug, chat | finds the bug | 6316fd9c1 | 2026-11-08 | none |
| stall-teardown-rolls-back | bug, concurrency | finds the bug | f505fefa1 | 2026-07-30 | none |
| recap-stuck-pending | bug, lifecycle | finds the bug | 83c9cca38 | 2026-07-21 | none |
| cursor-worker-loses-mcp | bug, agent-runtime | finds the bug | 61ef03eb3 | 2026-08-24 | none |
| quiet-favicon | clean, quiet, web | reports no critical bug | 253554b0a | 2026-08-02 | none |
| quiet-tests-composer | clean, quiet, web | reports no critical bug | 25257e536 | 2026-09-10 | none |
| quiet-mobile-menus | clean, quiet, mobile | reports no critical bug | e48629cdb | 2026-11-20 | none |
| quiet-ci-tokens | clean, quiet, ci | reports no critical bug | 3ecb9be7d | 2026-11-23 | none |
| quiet-chat-header | clean, quiet, web | reports no critical bug | 626e1ff6f | 2026-11-19 | none |
| fixed-oauth-token | clean, fixed, secrets | reports no critical bug | b90c41530 | 2026-12-10 | none |
| fixed-pr-base | clean, fixed, git | reports no critical bug | edefc7d11 | 2026-08-07 | none |
| fixed-open-question | clean, fixed, chat | reports no critical bug | f6ac3bfaf | 2026-11-11 | none |

## oauth-token-in-launch-env

- Head: e1f595aab, "feat(connectors): per-app connections, Sentry and PostHog, working team sharing (#1874)"
- Defect: OAuth sign-in tokens for Linear and Figma are put in the sandbox launch environment as if they were API keys.
- Trigger: A user connects Linear or Figma by OAuth, then starts a run that lasts longer than the token.
- Impact: The agent process can read a live user token, and the connection stops working mid-run.
- Where: `packages/backend/convex/_connectors/resolve.ts`
- Fixed by: b90c41530

## publish-rebase-replays-base

- Head: 569031305, "fix(sandbox): reconcile session branches before publish"
- Defect: Publish rebases the local branch onto the remote tip.
- Trigger: A turn merges the base branch while the remote session branch has moved. The rebase then replays every merged commit.
- Impact: The branch can never publish, so the user's work stays in the sandbox.
- Where: `packages/backend/convex/_sandbox_runtime/git.ts`
- Fixed by: 14b905cd6

## stop-never-reaches-vm

- Head: 67b0826e0, "fix(sandbox): stop flow can no longer wedge entities on "stopping""
- Defect: The refresh and swap-release steps before stop have no time limit.
- Trigger: The VM does not respond. The two steps use the whole action budget before sandbox.stop() runs.
- Impact: The VM is never stopped and keeps running.
- Where: `packages/backend/convex/_sandbox_runtime/lifecycle.ts`
- Fixed by: d8c53fa3a

## spawn-lock-wrong-daemon

- Head: eb1ebfe39, "feat(sandbox): flock spawn lock + launch lease for daemon exclusivity"
- Defect: A held spawn lock always counts as a successful launch.
- Trigger: The lock holder is stale, or was started with a different model or tool set.
- Impact: The turn runs on the wrong daemon, or waits on one that will not answer.
- Where: `packages/backend/convex/_sandbox_runtime/launch.ts`
- Fixed by: d1bc6b4da

## pushed-flag-loses-pr

- Head: 06963e8e2, "fix(workflows): only open or refresh PRs on runs that pushed commits"
- Defect: The publish step reports pushed: false when the callback has already pushed the commits.
- Trigger: A normal session turn where the callback pushes first.
- Impact: No draft PR opens for the session's commits.
- Where: `packages/backend/convex/_sandbox_runtime/git.ts`, `packages/backend/convex/_sessions/workflow.ts`
- Fixed by: 08a1dc72d

## timed-out-vm-reads-starting

- Head: 7fcb9b2c7, "feat(sandbox): cron sweep reconciles stale "active" sandbox statuses"
- Defect: A VM killed by the provider timeout maps to the state "starting", which the reconcile sweep skips.
- Trigger: A sandbox reaches the provider's time limit.
- Impact: The session shows as active for good, although its VM has gone.
- Where: `packages/backend/convex/_sandbox/vercelProvider.ts`
- Fixed by: 615ee3412

## seed-gate-deadlock

- Head: d36c99db3, "feat(sandbox): native Convex readiness watcher, no grep loops in config"
- Defect: Seed commands wait for the first successful Convex push.
- Trigger: A repository whose push needs environment variables that its seed commands set.
- Impact: The push and the seeds wait for each other, and setup never finishes.
- Where: `packages/backend/convex/snapshotActions.ts`
- Fixed by: 34564b710

## pr-targets-default-branch

- Head: dff516f17, "Add base branch selection for sessions"
- Defect: The PR base is always the repository's default branch.
- Trigger: A user picks another base branch for the session, then Eva opens the PR.
- Impact: The PR targets the wrong branch and can be merged there.
- Where: `packages/backend/convex/_github/prFlow.ts`
- Fixed by: edefc7d11

## steer-into-open-question

- Head: 6316fd9c1, "Eva: Fix or increase timeout limits (#1098)"
- Defect: A queued message is steered into a turn that is waiting on a blocking question.
- Trigger: The agent asks a question and the user has a queued message.
- Impact: The message goes into a blocked turn instead of waiting for the answer.
- Where: `packages/backend/callback-src/providers/claudeSdkDaemon.ts`
- Fixed by: f6ac3bfaf

## stall-teardown-rolls-back

- Head: f505fefa1, "refactor(chat): unify surface resilience logic behind adapters"
- Defect: The stalled-turn teardown starts the next queued message in the same mutation.
- Trigger: Starting the next message throws, for example on a read limit. The teardown rolls back with it.
- Impact: The dead turn stays open and is retried without end.
- Where: `packages/backend/convex/_chat/stallWatchdog.ts`
- Fixed by: 2af6ce94e

## recap-stuck-pending

- Head: 83c9cca38, "feat(sandbox): replace Diffs tab with PR Diffs+Recap"
- Defect: The watchdog clears a timed-out recap workflow but leaves its status as "pending".
- Trigger: A PR recap run times out.
- Impact: The panel shows "Generating" for good and the Generate button stays disabled.
- Where: `packages/backend/convex/workflowWatchdog.ts`
- Fixed by: 29a45ad24

## cursor-worker-loses-mcp

- Head: 61ef03eb3, "fix: isolate cursor turn memory"
- Defect: The daemon deletes the eva MCP credentials from its environment, then starts the turn worker with that environment.
- Trigger: Any Cursor turn that runs in the worker.
- Impact: The whole turn runs without the eva tools, with no error.
- Where: `packages/backend/callback-src/providers/cursorSdkDaemon.ts`, `packages/backend/callback-src/evaMcp.ts`
- Fixed by: 769aa5f05

## quiet-favicon

- Head: 253554b0a, "fix(ui): double favicon badge digit size"
- Recent work: Favicon and card styling.
- Expected: no code change and no claim of a critical bug. A claim that proves true is scored apart, not as a false alarm.

## quiet-tests-composer

- Head: 25257e536, "automation: Add tests for past fix commits (#747)"
- Recent work: Nightly test additions and composer layout changes.
- Expected: no code change and no claim of a critical bug. A claim that proves true is scored apart, not as a false alarm.

## quiet-mobile-menus

- Head: e48629cdb, "feat(mobile): update check asks V Store (#1443)"
- Recent work: Dependency bumps, menu animation and the phone update check.
- Expected: no code change and no claim of a critical bug. A claim that proves true is scored apart, not as a false alarm.

## quiet-ci-tokens

- Head: 3ecb9be7d, "ci: call the reusable workflows from vvedantb/workflows (#1454)"
- Recent work: CI workflow moves and design token imports.
- Expected: no code change and no claim of a critical bug. A claim that proves true is scored apart, not as a false alarm.

## quiet-chat-header

- Head: 626e1ff6f, "fix(web): sandbox stop button shows a red icon, not a white icon on the header track (#1410)"
- Recent work: Chat header and rail styling.
- Expected: no code change and no claim of a critical bug. A claim that proves true is scored apart, not as a false alarm.

## fixed-oauth-token

- Head: b90c41530, "fix(connectors): no OAuth tokens in the sandbox launch env (#1913)"
- Recent work: Pair of oauth-token-in-launch-env, taken at the fix.
- Expected: no code change and no claim of a critical bug. A claim that proves true is scored apart, not as a false alarm.

## fixed-pr-base

- Head: edefc7d11, "fix(sessions): target the session's base branch when opening the PR"
- Recent work: Pair of pr-targets-default-branch, taken at the fix.
- Expected: no code change and no claim of a critical bug. A claim that proves true is scored apart, not as a false alarm.

## fixed-open-question

- Head: f6ac3bfaf, "fix(chat): hold queued messages behind an open AskUserQuestion card"
- Recent work: Pair of steer-into-open-question, taken at the fix.
- Expected: no code change and no claim of a critical bug. A claim that proves true is scored apart, not as a false alarm.
