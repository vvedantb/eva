# Chat shows PR, account and toggle changes

## Before

- Only model, reasoning and provider changes had status lines, plus property edits people made.
- A PR had a line only when a merge finished a project task.

## After

- A line shows when a PR is opened, merged, closed or reopened.
- A line shows when the AI account, Fast mode, 1M context or thinking changes, on web and mobile.

## Decisions

- Account lines work on old chats, because messages already saved the account.
- Toggle lines start with new messages: each now records `runTraits`.
- "PR merged → Done" is now "PR #12 merged"; one line per PR step.
- Left out: status moves Eva makes herself, archive, the automatic title and sandbox start or stop.
