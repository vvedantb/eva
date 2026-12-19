# Chat agents may open the PR when the user asks

## Before
- Every chat follow-up said "Never run `gh pr create` for this branch". When the user asked the agent to open and merge a PR, it refused and sent the user to GitHub.

## After
- `_sessions/prompts.ts`: the first-turn chat section and the follow-up guard rails say Eva opens the branch's PR after the turn, and the agent runs `gh pr create` itself when the user asks to open or merge one.
- Safe because the GitHub webhook links any PR whose branch is `eva/(session|task|project)-<id>[-suffix]` (`resolvePrOwnerFromBranch`), and Eva's own PR step reuses an open PR (`createPullRequestWithGitHub`).
