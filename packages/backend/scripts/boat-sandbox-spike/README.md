# boat as a sandbox provider: live trial

Go / no-go check for [boat](https://docs.boat.dev) behind `convex/_sandbox/provider.ts`.
Run on 2026-12-26 against the live API. Verdict: go, with the adapter work below.

```bash
BOAT_API_KEY=... node spike.mjs                 # all groups
BOAT_API_KEY=... node spike.mjs lifecycle       # runtime | lifecycle | copies | access
```

The script labels what it creates `eva.purpose=provider-spike`, passes `noEnv` so no
account secret enters a sandbox, and deletes only its own sandboxes. It stops itself
after 100 s and still cleans up.

## Results (`default` size: 4 vCPU, 8 GB; one run each)

| Check | Result |
| --- | --- |
| Create | 1.2 to 2.5 s |
| Command round trip | 150 to 340 ms |
| Docker, sudo, swap, tmux, node, pnpm, claude, codex | Work |
| Public preview URL and WebSocket | Work; no frame headers; same URL after a cold resume |
| Stop | 9 s |
| Resume, soon after the stop | 0.5 to 0.7 s, processes still alive |
| Resume on a fresh machine | 7 to 12 s, processes gone |
| Save a snapshot, then boot from it | 9 to 12 s, then 6 s |
| Fork a running sandbox | 6 s, but the last write was missing |
| Outbound allowlist | Enforced; the preview still works |
| Command on a stopped sandbox | 409 `machine_not_running`; it does not resume |

## What the adapter must do

- **Persist `/tmp`.** A fresh machine, a fork and a snapshot all lose `/tmp/repo` and
  `/tmp/claude-config`. Folders at `/` survive. A bind mount is gone after a cold
  resume but its data is kept, so mount again on every start.
- **Copy exactly.** Fork through a saved snapshot; a direct fork uses the last
  background snapshot.
- **Wrap `cwd`.** The API refuses `/etc` with 400, so put `cd` in the command.
- **Write system files in two steps.** The file API refuses `/vercel/sandbox`. Write to
  `/tmp`, then move with sudo.
- **Expect no answer from the preview of a stopped sandbox.** The request hangs.
- **Install Xvnc.** It is not in the image.
- **Always send `noEnv: true`,** or the account's own secrets enter the sandbox.
- `~/.cache` is not kept, so package caches start cold after a cold resume.

Not tested: a full Eva chat, the agent with real credentials, the desktop, or load.
