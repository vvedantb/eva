# Preview comment follow-ups go to the comment's thread

## Before
- When a task finished work from a preview comment, the coordinator's answer posted in the project chat with a quote, and also showed in the comment's thread.
- The comment in the chat did not count it as a reply, and the commenter got no thread notification.

## After
- The answer posts only in the comment's thread. The comment shows its reply count, and the commenter gets a notification.
- Project news in the same update stays in the project chat.

## Decisions
- The first reply to a new comment stays in the chat, because it lands next to the comment.
- A decision for the person is also a pinned question, so it stays visible in the project chat.
- A one-time migration (`dataMigrations:moveCommentFollowUpsToThreads`) moves the old follow-ups. It notifies nobody, and direct replies stay in the chat.
