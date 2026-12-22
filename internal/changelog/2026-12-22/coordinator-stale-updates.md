# Fewer stale messages in project chats

## Before
- Eva queued "PR … is open, merge it if told to" behind a running turn. The agent often merged the PR in that turn, then got the message and spent a turn on nothing.
- Each project update listed every preview comment sent to the task until a person resolved it, even after Eva had replied.

## After
- When a PR merges or closes, its queued "PR is open" message is removed (`dropQueuedPrOpenFollowUp`).
- An update leaves out a comment once Eva replied to it after the work was sent (`unansweredComment`). Sending more work for the comment lists it again.

## Decisions
- "Answered" comes from the replies already stored, so there is no new field and no migration.
- A comment sent to two tasks counts as answered after the first reply.
