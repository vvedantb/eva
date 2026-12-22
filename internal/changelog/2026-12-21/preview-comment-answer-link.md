# Preview comments record their answer

## Before

- The Preview comments drawer guessed a comment's answer: the first top-level assistant message after it.
- When a person's message came first, the drawer showed the comment as unanswered, even though the chat showed Eva's answer.
- After a stall retry, the drawer still pointed at the failed message.

## After

- `messages.answerId` on a comment points at the assistant message that answers it (`by_answer` index).
- It is set at dequeue (also on a start error), when a comment steers into a running turn, and moved on a stall retry or an account retry (`_messages/commentAnswers.ts`).
- The drawer reads the link and does not guess.

## Decisions

- A new comment still answers as a top-level chat turn, not a thread reply, so the coordinator's work stays in the main timeline.
- The link sits on the comment, not on the assistant message, because one turn can answer several merged instant sends.

## Follow-ups

- Run `npx convex run dataMigrations:backfillCommentAnswers --prod` after the deploy, so older comments keep their answers.
