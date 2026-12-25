# Requests from teammates stay until you answer them

## Before

- Any message you posted in a chat closed every mention of you there, answered or not.
- The Inbox mixed what waits on you with "New since you looked", and FYI mentions counted as Needs you.

## After

- A teammate's request shows as a card above the message box, with Reply and Dismiss, in sessions, tasks and projects, on web and phone. Reply quotes the message and mentions the person. For a thread, it opens the thread.
- A request closes when you send that reply, mention the person who asked, or dismiss it.
- The Inbox lists only what waits on you, newest first, one row for each request. The footer has the action for the row: Reply, Answer, Review PR or Retry, and Dismiss.
- "New since you looked" is gone: unread chats are in the Work sidebar. Task assignments, thread replies and other updates are in History.
- FYI mentions show no card, are not in the Inbox and are not sent again as reminders.
- Undo after Dismiss puts the request back.

## Decisions

- The message behind a request is matched by its author and text, not stored, so requests from before this change get a card too.
- Eva's questions, PRs and failed runs have no Dismiss: they clear when the work moves on.

## After the deploy

- Done: `dropInboxReadFields` ran on prod, and the retired `chatReads` fields and the migration are removed.
