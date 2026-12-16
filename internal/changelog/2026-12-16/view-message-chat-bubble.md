# "View message" shows the message in a chat bubble

- The "View message" dialog (web) and sheet (phone) show the message in its chat bubble, not as plain text. The title, close button and scrolling stay as before.
- Eva's sends to tasks, quiet replies and Ave's messages use the tinted Eva bubble on the left. Task, agent, automation, PR check and MCP messages use your own message bubble on the right.
- The web "Message from" exchange now draws the coordinator's messages in the tinted Eva bubble too (the phone already did).
- One rule for web and phone: `systemMessageBubble` in `@eva/shared`. Web bubble classes live in `MessageBubble.tsx` and `ChatMessage` uses them; the phone `MessageBubble` sits next to `EvaReply`.
- Dev preview: `/dev/feature-previews?feature=view-message` (fake data).
