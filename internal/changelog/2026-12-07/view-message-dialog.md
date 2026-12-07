# "View message" opens a dialog

- "View message" on a system line ("Message from …", "Message via MCP" and named senders) opens a centered dialog on web and a bottom sheet on the phone. It no longer opens over the chat in the thread panel or on a new phone screen.
- The title is the line's label. The body is read-only and scrolls: the whole coordinator ↔ task exchange for a "Message from" line, the message text for the others. Esc, a click outside or the close button closes it.
- Manager Ave's chat uses the same dialog and sheet, so its inline expand is gone.
- Removed the `?exchange=` and `?viewMessage=` chat params, the phone `exchange` and `message` routes and the `messages.systemMessageById` query. The line already has the message text.
