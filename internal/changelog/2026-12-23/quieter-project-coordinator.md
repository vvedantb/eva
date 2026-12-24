# Quieter project coordinator

## Before
- The coordinator could reply for every PR to review, so tasks that finished minutes apart each got a message, often followed by a correction.
- Questions written inside a reply were buried by later news, and settled questions came back.

## After
- PRs to review come as one list: when no task is working, when five are ready, or at once when the next work needs a merge.
- A PR counts as ready only when CI passed on its latest commit (or the repo has no CI), it has no conflicts and its task has no fix left.
- Every question is pinned with AskUserQuestion, and a point a person already settled is not asked again.
- Automatic replies leave out commit hashes, routine steps that went as planned and what did not change.

## Research
- In the last 50 messages of two project chats, 11 of 16 and 9 of 12 automatic turns posted a reply.
- One PR went from "ready" to "please wait" to "ready again".

## Decisions
- Changed `COORDINATOR_RULES`, not the 2-minute wake window: a longer window delays failures and still gives one reply per slow task.
- Five ready PRs also trigger the list, so a project that always has a task running still reports. Five is a judgement, not a measurement.

## Follow-ups
- Prompt rules are not enforced by code. Compare the share of silent turns after a few days of use.
