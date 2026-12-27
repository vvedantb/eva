# An agent on the user's computer can start more chats there

## Before

- Only the New dialog could pick a computer. An agent in a chat on a computer could start new chats in the cloud only.

## After

- `launch_session` has a new input, `computer`: the name or id of one of the user's own computers.
- An unknown name gets an error with the names to choose from. An offline or full computer gets an error too, because the New dialog greys it out.

## Decisions

- An agent in the cloud, Manager Ave included, cannot use it (`resolveMcpComputer`). Teammates with access to the app can open a cloud sandbox and use the token in it, so only the user's own click puts the first chat on their computer. A chat on that computer is open to the user alone, so its agent may start more.
- A program in a sandbox can no longer pick a computer with the sandbox's own token (`claimComputer`).
- No `any` here: it can fall back to the cloud, and the agent would not know.
