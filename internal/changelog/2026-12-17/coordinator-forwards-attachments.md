# Coordinator forwards attachments to tasks

- New MCP tool `list_chat_attachments`: the files on the newest messages of the caller's chat, each with its `messageId` and `index`.
- `send_chat_message`, `create_task`, `create_and_run_task` and each `create_tasks_batch` task take `attachments: [{ messageId, index }]` (Zod, at most 5). The caller must be able to read each message's chat.
- Forwarded files are copies (`withForwardedAttachments`), so the receiver owns them: removing a queued message or a task file never deletes the person's upload. A failed send deletes the copies.
- A task gets the files on its first run; a sent message carries them on its turn. Both use the person-upload path: the files land in the sandbox with the "The user attached the following file(s)" note.
- A message that answers a task's question or reopens a merged task now keeps its files too (person or coordinator). Before, `routePersonChatMessage` dropped them.
- Web and phone show forwarded files under the system line, as the thumbs and chips of a person's upload (`forwardedAttachments` in `@eva/shared`).
- The coordinator prompt tells it to forward files that show what to build instead of describing them.
