# Eva reviews each pull request once

## Before
- Nothing read a pull request's code between passing checks and a person's merge. The last 15 pull requests merged into `main` had no review and no inline comment (GitHub, 24 December 2026).
- `allowedTools` limited Claude runs only. A one-shot Cursor run got every tool and the Eva MCP server.

## After
- When a watched pull request's checks first pass, Eva starts one review (`startPrReview`, `prReviewWorkflow`). With no checks, it starts 10 minutes after the pull request opens.
- A second model reads the chat's requests, the diff and a checkout of the branch. It does not get the author's replies, the pull request text or changelogs. It prefers another model family: Grok 4.7 for a Claude author, else Claude Opus. It uses the chat owner's connected account, or the team's key.
- Findings reach the author's chat as one message. The author checks each one, fixes the real ones and calls `settle_pr_review`. A clean, skipped or failed review shows nothing in the chat and is recorded in `prReviews`.
- It never blocks a merge. There is no switch.
- New `readOnly` agent launches: read and search tools only, no MCP servers, and a read-only git token (Claude and Cursor).
- Pull requests that were already green get no review.
