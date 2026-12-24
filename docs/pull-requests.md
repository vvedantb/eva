# Pull requests (many per chat)

A session, quick task or project can hold several pull requests. Every one is a row in `pullRequests`; the owner holds a small summary of them.

## Data model

| Table / field | Purpose |
|---|---|
| `pullRequests` | One row per PR: `repoId`, `prUrl` (unique), `prNumber`, `headBranch`, `baseBranch`, `title`, `state`, `stateOnArchive`, `primary`, `origin`, `owner`. Indexes `by_pr_url`, `by_session` / `by_task` / `by_project` (on `owner.*`), `by_repo_and_head_branch`. |
| `owner` | `{ kind: "session", sessionId, sessionRepoId? }` or `{ kind: "project", projectId }`. Every piece of work (standalone, project session, Draft) is a session, so its PRs are session-owned. A linked repo's PR names its `sessionRepos` row. `{ kind: "task", taskId }` is old data until `dataMigrations:tasksIntoSessions` runs. |
| `primary` | The PR Eva's own flow opened for the owner's current branch. At most one per owner; a newer Eva PR demotes the old one. Drives Mark PR ready and title sync. |
| `origin` | `eva` when Eva's flow opened it, `agent` when it was attached from a webhook (the agent or a person opened it on an Eva branch). |
| `sessions/projects.prUrl, prState, prCount` | Summary, written only by `syncOwnerPrSummary`, so list rows need no join. `prUrl` is the primary (else the newest). `prState` stays live while any PR is live, then reads merged if any merged, else closed. With one PR it is exactly that PR. |

All writes go through `_pullRequests/store.ts`. Nothing else patches a PR row or a summary.

## How a PR gets linked

1. Eva's flows record their own PR: `createDraftSessionPr` / `createDraftSessionRepoPr` (sessions), `finalizeRunStatus` (task and project runs), the manual Create PR actions.
2. Every `pull_request` webhook lands in `githubWebhook.ts:handlePullRequestEvent`. An unknown URL is attached from its head branch: `eva/session-<id>`, `eva/task-<id>`, `eva/project-<id>[-vN]`, each optionally followed by `-<slug>`. The webhook's repository must match the owner's repo (or one of a session's linked repos), and a head from a fork is never attached.
3. The agent prompt tells the agent to open its own PRs from `<chat branch>-<slug>`, so they link back automatically.

## Lifecycle rules

- **Session:** archives when every PR it holds is terminal; a reopened PR brings it back. Archive closes every live PR and remembers each state; unarchive reopens exactly those.
- **Work status:** a merge moves only project work to Done. Work outside a project waits for Mark as Done, and its card shows a Merged or Closed badge. Marking work Done never closes a PR.
- **Project:** draft/ready events on the primary PR move the review phase. Merging the PR of the current branch starts a new branch version. The project completes (or cancels) once every PR is terminal.
- Opening a PR or refreshing one is decided by `isFirstTaskOnBranch`: is there a live PR on the branch the run pushes to.

## Agent PR watch

On for every user (the old `prWatch` experimental flag is retired; its stored field stays so user rows validate). `recordPullRequest` starts a watch on every new live PR row it links (Eva's own PR or one the agent opened on a chat branch). The agent can restart an ended watch with the chat-self MCP tool `watch_pull_request`, or stop one with `unwatch_pull_request`. The state is the optional `pullRequests.watch` field; `pullRequests.setWatch` turns it on or off from the UI: an eye toggle on each open PR row in the Review pane, "Watch for updates" / "Stop watching" in every PR menu (web "…" menus, the View PR chip, the phone's PR sheet), and an eye on the View PR chip while any of the chat's PRs is watched.

- No polling. `http.ts` hands the PRs from new comments and reviews (`parsePrCommentActivity`: trusted people and any bot) and from any completed check suite, whatever its conclusion (`parseCiCompleted`), to `_pullRequests/watch.ts:noteActivity`. A final commit `status` (Vercel and the like) names branches, not PRs, so `noteHeadStatus` finds watched PRs by head branch (index `by_head_and_watch`). A push to a watched PR's base branch (`noteBasePush`, index `by_repo_base_and_watch`) is the cue for merge conflicts, since GitHub sends no event when a PR starts to conflict.
- `startWatch` reads a baseline at once; that first read reports only new comments, so state that was already true never wakes the agent. Each burst then schedules one check 60s later (`watchCheck.ts`). It reads the PR's state, head, `mergeable` and all checks with `isRequired` in one GraphQL call, plus new feedback through the automation `fetchFeedback`. The pure `watchEvaluate.ts` decides what is new; the wake goes through `orchestratorSendMessage`, so it queues behind a running turn.
- Remarks come from `collectFeedback` with `bots`: trusted people, any GitHub App bot (Codex, CodeRabbit), and Eva's own app only when the comment carries `AUTOMATION_COMMENT_MARKER` (automation run comments). The agent posts as the same app without the marker, so it never wakes itself. The wake message tells the agent to verify each comment, fix only confirmed bugs, and ask the user about design suggestions.
- The watch ends when the PR merges or closes, on unwatch, after 10 comment-only wakes in a row, after 5 wakes with bot remarks and none from a person (`botWakes`; this stops a bot and the agent waking each other on every push), after 15 minutes of failed reads (a partial GraphQL answer, where the app may not read some check items, is not a failure: those items are skipped and logged), or when the chat (or the session chat that asked) is archived or deleted. When a limit or the failed reads end it, `recordCheck` posts a neutral system alert in the chat (`prWatchEndedAlert`), so the user knows to turn it back on.

## UI

The sandbox Review pane has a Pull requests tab (`…/review/prs`) on all three chat surfaces. It lists every PR the chat holds; picking one points Summary, Timeline and Code at it (`?pr=<pullRequestId>`, else the primary). The "More" menu lists each PR when there is more than one.

## Migration

`backfillPullRequests` moved the old PR fields into rows. It has run in prod, so it and the old fields (`sessions.prStateOnArchive`, `sessionRepos.prUrl/prState`) are gone.
