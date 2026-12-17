# Project chats: Eva answers only @Eva, and reads every message

- In a project's coordinator chat, a person's message without `@Eva` is now stored as a quiet message. It starts no turn; people it mentions are notified. `@Eva` starts a turn in the main chat.
- Still wakes Eva: the chat's first message (before Eva's first turn), the answer to her pinned question, agent and MCP sends, task turn ends, PR checks and routines. Sessions, quick tasks and project task chats keep the old rule (quiet only for teammate-only mentions). Thread replies are unchanged.
- One rule: `chatMessageRoute` in `@eva/shared` takes a `ChatSurface` (`session`, or `project` with stage `new` | `answering` | `listening`). The server reads it with `existingChatSurface`; the web optimistic paint with `chatWakeSurface`.
- A woken turn opens with the quiet messages since the last turn, each with author and UTC time, rendered by `renderChatPost` (shared with the thread prompt). Limit raised to 30 messages and 12,000 characters.
- A quiet message no longer revives a retired coordinator session.
- The coordinator prompt states the wake rule and that she reads the quiet messages.
- Thread prompt: when the `@Eva` post asks a question or for her view ("thoughts?"), she answers with her opinion in the thread and starts no tasks or changes. She acts only when the thread asks her to do something.
