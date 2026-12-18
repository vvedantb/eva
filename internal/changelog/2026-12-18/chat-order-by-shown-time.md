# Chat order: messages sent during Eva's turn show above her reply

- Eva's reply row is created when her turn starts, so a message sent mid-turn (project chats hand it to the running turn at once) rendered below a reply that appeared later. Rows jumped as turns finished.
- `orderChatRows` in `@eva/shared/chatRows` (inside `visibleChatMessages`, so web and phone share it) orders rows by `chatRowShownAt`: a finished reply counts from `finishedAt`, an open empty reply counts as last, every other row from creation. Reply-part rows tie with their reply and follow it by creation.
- `placeTaskEvents` uses the same time; `buildPrecedingUserTurns` keeps creation order, so a mid-turn message is never taken as the prompt of the reply under it.
- Session and quick-task chats do not change: their mid-turn messages queue and are written after the reply finishes.
