# Coordinator chats never publish a branch

- Project coordinator turns no longer commit, push or publish. "Failed to publish session branch" cannot appear in a coordinator chat.
- At each turn end, the coordinator's checkout returns to the project branch at its GitHub tip, so a child-task branch it opened, or a stray commit, does not carry into the next turn.
