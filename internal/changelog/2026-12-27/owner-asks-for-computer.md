# An agent in a cloud chat can use your computer when you ask

## Before

- An agent in a cloud chat could not start, see or message a chat on the user's own computer, also when the owner of the computer asked for it. Only Manager Ave and chats on the computer could.

## After

- When the owner asks with their own message or click, the agent can start a chat on their computer, follow it and message it.
- When a teammate, another agent or Eva starts the turn, the agent cannot.

## Decisions

- The rule is who asked for the turn (`worksForUser` in `mcp/privateChats.ts`). An agent keeps the token of the person who started it, so the token alone does not say who asks.
- "In person" means that a login of the app sent the message (`isPersonCalling`). The queue and the turn keep this (`queuedMessages.fromPerson`, `turns.askedInPerson`). Without it, a teammate could ask the agent to send a message to itself, and that message would count as the owner's. Text of a pull request comment cannot use the computer either.
- A waiting message that a teammate or an agent edits no longer counts as the owner's (`queuedMessages.update`).
- Earlier messages in the chat, and messages that a teammate adds while the agent works, do not count. The owner of the chat and the computer decided this.
- A turn that runs during the release has no `askedInPerson` yet. It counts as before (`askerInPerson`).
- Known limits: a teammate who opens the terminal of a shared cloud chat can use the agent's token while it works for the owner. If a teammate started the agent, it holds their token, so it refuses the owner's computer until the agent starts again. The chat on the computer runs in its own container, away from the owner's files.
