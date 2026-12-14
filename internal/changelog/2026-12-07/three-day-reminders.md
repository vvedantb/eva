# 3-day reminders

- Once a day, Eva raises again what still waits on someone: a mention nobody answered, and a quick task in Code review or Business review whose reviewer has not touched it for 3 days. It goes back to the top of the Inbox, unread, with a push and email by the person's settings; then every 3 days.
- Only items from the last 4 weeks are reminded, so old history is never dug up.
- `_notifications/reminders.ts` (`remindWaiting`, daily at 08:00 UTC in `crons.ts`); new optional `notifications.remindedAt` and the index `by_type_and_read_and_createdAt` (additive, no migration). The Inbox sorts a reminded item by its reminder time.
