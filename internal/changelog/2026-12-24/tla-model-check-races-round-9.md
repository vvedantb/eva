# Ten more races found with TLA-ts model checking, round 9

- A stopped OpenCode turn now stops. Before, the OpenCode server kept working on it, and its text showed up in the answer to your next message.
- Stop frees an OpenCode chat at once. Before, the old runner kept its lock for some seconds and the next message could fail to start (`buildKillEntityRunnerCmd`).
- A late stop no longer hits the turn after it. Starting or stopping OpenCode no longer kills a `claude` or `codex` you run yourself in the sandbox terminal.
- OpenCode no longer shows your own prompt as agent text while it works.
- An agent process no longer shuts down for being idle while it is picking up a message.
- A message, a Stop or a "stop this agent" is no longer lost when the reply to the agent's pick-up request is lost: the same request gets the same answer (`claimId`, `lastClaim`).
- A background agent that finished no longer shows as running because an older report arrived late.
- Merge and review now act only on the commit you looked at. If someone pushed since, GitHub refuses and you are asked to look again. Old open tabs and old phone apps need a reload or update to merge or review.
- A save that finishes late no longer closes a different dialog, wipes new text or moves you to another page (`useWhileMounted` in `@eva/shared`).
- Dialogs that create or delete things stay open until the save ends.
