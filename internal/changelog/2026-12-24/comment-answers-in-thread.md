# Eva's first answer to a preview comment posts in its thread

## Before

- The first answer to a preview comment posted in the main chat, and every later answer in the thread, so one conversation sat in two places.
- Thread posts left out the screenshots Eva made.

## After

- A turn that answers one preview comment runs in that comment's thread (`commentThreadOf`), in sessions, quick tasks and projects. The commenter gets the thread notification.
- In the chat, a preview comment shows its reply count and Eva's newest answer in one line, or "Working…" (`threads.latestAnswer`), on web and phone.
- Thread posts show Eva's screenshots and files.
- A project coordinator's reply parts each go where their message is: a comment's part to its thread, a chat message's part to the main chat.

## Decisions

- One turn for several comments or messages stays in the main chat, because it has no single thread.
- A usage-limited answer waits in the main chat, because the recovery card and the queue hold read only the main chat. It goes back to the thread when the work resumes there.
- Publish failures and ended PR watches always post in the main chat: they are about the chat, not one comment.
- No migration: `answerId` already shows an old answer in its comment's thread.

## Supersedes

- "A new comment still answers as a top-level chat turn" in `2026-12-21/preview-comment-answer-link.md`.
