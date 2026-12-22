# "View message" shows each message in a chat bubble under its sender

- The "View message" dialog (web) and sheet (phone) show the message in a chat bubble, not as plain text. The title, close button and scrolling stay as before.
- Every message sits on the left. Eva's messages show Eva's sender row (Eva mark, "Eva", time) over the tinted Eva bubble. A task's messages show the task icon (`IconChecklist`) and "#12 Fix login" over a teammate-style bubble.
- Ave's messages use the tinted bubble; automation, PR check, MCP and agent messages use the teammate-style bubble. Neither shows a sender row, because the title already names the sender.
- One rule for web and phone in `@eva/shared`: `systemMessageSender` and `coordinatorExchangeSender` return a `ViewedMessageSender`. Web draws it with `ViewedMessage` (`MessageBubble.tsx`) and `SenderRow` (`EvaSenderRow.tsx`); the phone with the same names in `TeammateTurn.tsx`. `ChatMessage` uses the shared bubble classes.
- Dev preview: `/dev/feature-previews?feature=view-message` (fake data).
