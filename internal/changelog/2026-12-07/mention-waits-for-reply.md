# A mention waits until you reply

- An @mention stays in your Inbox under Waiting on you until you post in that chat or thread, or press Done. Opening it, its thread or its pop-up no longer clears it.
- Other Needs you items (Eva's answers, routed questions, agent messages) still clear when you open them.
- Rule: `waitsForReply` in `@eva/shared/notificationRouting`; used by `notifications.markAsRead`, `markThreadRead` (opening vs posting) and the web pop-up.
