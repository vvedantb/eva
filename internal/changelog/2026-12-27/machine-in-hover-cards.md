# The machine of a chat, in the hover cards

## Before

- No hover card said where a session or project runs.
- On an own computer, the Browser tab said "Connected to vercel-sandbox@…" and the terminal prompt was `vercel-sandbox@…`. The Linux user has that name on every provider.
- Some errors and logs named Vercel for steps that run on every provider.

## After

- The hover card of a session, project, tab and board card has a line for the machine: "Old laptop · Online", "Cloud · Vercel Sandbox", "Cloud · Agent37" or "Cloud · boat".
- The phone has no hover, so the same line is under Properties of a session and a project.
- The Browser tab says "Connected to your computer", or the name of the cloud provider. The terminal prompt says `eva` on every provider.
- The preview error, the console log and the Docker log do not name Vercel.

## Decisions

- One query, `sessions.machine`, answers for a session and a project. A project's machine is that of its coordinator chat. A chat with no sandbox yet shows the provider that the app uses now; a chat with one stays on the provider in its sandbox id.
- The Linux user keeps its name: scripts, snapshots and folders on every provider use it. Only the prompt and the screen name change.
- An open Browser tab or terminal keeps its old name until it starts again.
