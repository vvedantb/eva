# Per-repo sandbox provider: Vercel or Boat

## Before

- Every sandbox ran on Vercel. `SandboxCredentials` had one kind, and preview links, retention sweeps and the terminal assumed it.

## After

- `githubRepos.sandboxProvider` (`"vercel" | "boat"`, default Vercel) is set from repo settings. It applies to new sandboxes only and rebuilds the snapshot. The routing client in `_sandbox/factory.ts` sends an existing sandbox to its owner by id (`bx_` is Boat), so a switch never strands one.
- `_sandbox/boatProvider.ts` implements the full `SandboxClient` contract over Boat's REST API. The app's sandbox size picks the Boat machine (2, 4 or 8 vCPU).
- The Boat terminal is an in-VM PTY bridge (`_pty/boatBridge.ts`) behind the preview proxy. It speaks the frames the web terminal already uses.
- Boat needs `BOAT_API_KEY` as a repo or team env var. A missing key is an error that names the variable. The key never enters a sandbox.

## Decisions

- Boat snapshots keep only `/home/user`, so each boot links the repo, env file and agent home into it. The links are root-owned, because `fs.protected_symlinks` blocks root from following a user-owned link in `/tmp`.
- Eva does not apply `EVA_SANDBOX_EGRESS` on Boat (its network controls need the $500 plan). A repo with an outbound policy is refused on Boat, not run without it.
- A session fork stays on its source's provider, whichever one the repo prefers.
- The npm `@boatdev/convex` component was rejected: it makes `BOAT_API_KEY` mandatory for every push.

## Follow-ups

- Boat has no SOC 2 report yet. Repos with client data stay on Vercel until IG review.
- The leak sweep lists Vercel sandboxes only. Boat relies on its own 24-hour auto-stop as the backstop.
- Boat keeps a stopped disk for at least 14 days, then may delete it. Eva treats `snapshot_data_expired` as a gone sandbox. A snapshot not rebuilt for 14 days could expire too.
