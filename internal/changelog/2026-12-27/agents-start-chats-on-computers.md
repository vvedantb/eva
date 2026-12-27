# Agents can start a chat on the user's own computer

## Before

- Only the New dialog could pick a computer. Manager Ave and the agents in chats could start chats in the cloud only.

## After

- `launch_session` has a new input, `computer`: the name of one of the user's own computers, or `any` for the one with the least load.
- An unknown name gets an error with the names to choose from. An offline or full computer gets an error too, because the New dialog greys it out.

## Decisions

- Only the owner's own words can put a chat on their computer. A chat in the cloud can be shared, so in a chat the owner must have written every message of the turn (`resolveMcpComputer`). Manager Ave and MCP clients belong to one person, so they need no check.
- A program in a sandbox can no longer pick a computer with the sandbox's own token (`claimComputer`), because teammates can use the same sandbox.
- A chat with a computer still joins no project.
