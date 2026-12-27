# An agent in any chat can use your computer when you ask

## Before

- An agent in a cloud chat could not start, see or message a chat on the user's own computer, also when the owner of the computer asked for it. Only Manager Ave and chats on the computer could.

## After

- When the owner asks, the agent in any chat can start a chat on their computer, follow it and message it.
- When a teammate asks in the same chat, the agent cannot.

## Decisions

- The rule is who asked for the turn (`worksForUser` in `mcp/privateChats.ts`). An agent keeps the token of the person who started it, so the token alone does not say who asks.
- Earlier messages in the chat, and messages that a teammate adds while the agent works, do not count. The owner of the chat and the computer decided this.
- Known limit: a teammate can open the terminal of a shared cloud chat, and use the agent's token there while the agent works for the owner. The chat on the computer still runs in its own container, away from the owner's files.
