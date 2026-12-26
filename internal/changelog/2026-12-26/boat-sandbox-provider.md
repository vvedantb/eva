# Run an app's sandboxes on boat

## Before

- An app could use Vercel Sandbox or Agent37.

## After

- "Sandbox provider" in the app's Repository settings also offers boat, once `BOAT_API_KEY` is set on the app or its team. Existing chats stay on their provider.
- The key has its own slot in environment variables and stays out of sandboxes.
- Agent37: a chat on an app that uses pnpm or yarn starts. Its user could not install global npm packages, so the clone step failed and the sandbox was deleted.

## Decisions

- Eva's idle pause stops a sandbox, as on Agent37. boat's own two-hour limit is on only until Eva first looks the sandbox up, so one that a crashed create left behind stops by itself.
- A resume always takes a fresh machine: the old one can keep an agent process whose access has ended.
- Commands go to boat as input, not as command text, because boat keeps the text for 24 hours and it can hold tokens.
- `/tmp` and the home's `.cache` live on the kept disk and are mounted at each start, because boat drops both when it moves a sandbox to a new machine.
- A fork goes through an exact saved snapshot: boat's direct fork can miss the last writes.
- `noEnv` keeps the boat account's own secrets out of each sandbox.
- The Linux set-up and the HTTPS call that Agent37, boat and computers share live once, in `sandboxShell.ts` and `httpsCall.ts`.
