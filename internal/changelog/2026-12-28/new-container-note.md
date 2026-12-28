# A chat that continues in a new container

## Before

- 48 hours after a chat is deleted or done, Eva deletes its container. The messages stay, so the chat can continue in a new container.
- The agent there had no memory of the earlier messages, and nothing told it so. Eva also told it that "the session instructions from earlier in this conversation still apply", but it never had them.

## After

- The first message in the new container carries a note: the agent has no memory of the chat, work that was not pushed is gone, and it must first read the chat's Log and its last 50 messages.
- That message has all of Eva's instructions again.
- `get_agent_state` without an id reads the agent's own chat, also in a second tab.
- The note for a saved conversation that Claude cannot load says the same.

## Decisions

- The agent reads the messages itself. Eva does not paste them into the prompt: a long chat would fill it.
- The note comes until one answer is complete in the new container, so a first turn that fails does not lose it. A command such as `/goal` does not count, because it goes to the agent without the note.
- The time stays 48 hours.
- When a container disappears without Eva's action, Eva sees it only after it made the prompt. The note is then missing in that turn.
