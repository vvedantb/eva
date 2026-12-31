# The Inbox is a list of what needs you to act

## Before

- "Session archived" and "task complete" were 92% of December's notifications and filled History.
- Reading a question Eva sent to a person, or posting anything in its chat, removed it without an answer.
- An automation's email draft only showed as a notification that was easy to miss.

## After

- "Session archived" and "task complete" notifications are gone, from the app and the daily email.
- History is gone.
- A row stays after it is read, until it is resolved. Only a teammate's request has Dismiss.
- A question Eva sends to a person closes only when they answer it, or when the question itself is closed.
- An automation email that is ready to send, or failed to send, is in its owner's Inbox: one row for each automation, for its newest email. Send or Discard clears it.
- An agent can mark a note as needing a decision. It stays until the person writes in that chat, or the work is done.

## Decisions

- The old notification types stay in the schema, because old rows use them.
- Task subscribers are removed on web and phone: they existed only to be told when a task was done. The old `taskSubscribers` rows stay in the database, unused.
