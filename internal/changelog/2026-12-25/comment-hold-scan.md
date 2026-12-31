# Preview comments stop reading the whole chat window

## Before

- Every read of a chat's preview comments loaded its 50 newest messages, logs included, to look for a usage-limit wait. Most chats have no comments, so the result was an empty list.
- Each new message in the chat ran that read again.

## After

- A chat with no posted or queued comments reads no messages, and a new message no longer re-runs the query.
- Other chats read newest first and stop at the message that decides whether Eva waits. The 50-message window loads only during a wait.
- The queue hold, the automatic continue and the hand-over of cut-off comments use the same stop rule.
