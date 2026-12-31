# Run a chat on your own computer

## Before

- Every chat ran in a cloud sandbox.

## After

- Settings has "Computers", on web and phone. "Add computer" gives one command to run on a macOS, Linux or Windows computer that has Docker.
- The New dialog has a chip that says where the chat runs: Cloud or one of your computers. Offline computers are greyed out.
- Preview, terminal, desktop, files and fork work as in the cloud. A chat whose computer is offline says so, and its waiting message runs when the computer is back.
- Only the computer's owner can see or open its chats.

## Decisions

- Each local chat gets its own Docker container and clone, not a git worktree on the computer: Eva's set-up needs fixed Linux paths and sudo, and the agent must not reach the owner's files.
- The computer connects out to Eva and opens no port. Commands and answers are encrypted with a token that only Eva and that computer hold. Previews go through a Cloudflare quick tunnel.
- Each chat has its own Docker network, so one chat cannot reach another.
- Remove also stops the computer's chats, which ends the Git and Eva access of their containers. An idle chat sleeps when its computer goes offline; its container stops when the computer is back.
- A teammate can answer a question that the chat's agent sent to them, once per question. They cannot send a question from the chat.
- The runner touches only containers that carry Eva's label, and loads its new version by itself.
- No snapshots, no Docker inside a local chat, and no app with a network allowlist: a computer cannot apply that limit.
- A chat never moves to another computer or to the cloud, and cannot join a project, the board or a schedule.
- `eva/no-repo-access-for-session` stops a new session check that looks at repo access alone.
- `scripts/sandbox-contract/run.ts computer` checks the provider against the local Docker.
