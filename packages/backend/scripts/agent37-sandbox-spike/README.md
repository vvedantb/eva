# Agent37 as a sandbox provider: live trial

Go / no-go check for [Agent37](https://www.agent37.com/docs/agents-api) behind
`convex/_sandbox/provider.ts`. Run on 2026-12-26 against the live API. Verdict: go,
with the adapter work below.

```bash
AGENT37_API_KEY=... node spike.mjs                 # all groups
AGENT37_API_KEY=... node spike.mjs lifecycle       # runtime | lifecycle | copies | access
```

The script names what it creates `eva-spike-*` and deletes only its own instances and
templates. It stops itself after 100 s and still cleans up.

## Results (VM, `agent37-ubuntu`, 2 vCPU, 4 GB; one to three runs each)

| Check | Result |
| --- | --- |
| Create until a command works | 1.3 to 2.4 s |
| Command round trip | 270 to 340 ms |
| Docker, git, node, python3, Xvnc | Work |
| Public preview URL and WebSocket | Work; `frame-ancestors *` |
| Sleep | 3 to 10 s |
| Wake through a command | 0.7 s; memory and processes kept |
| Stop | 2 to 4.5 s |
| Cold start after a stop | 0.9 to 1.1 s; all files kept, processes and `/dev/shm` gone |
| Fork a running instance | 2.3 to 2.4 s; last write present, processes gone |
| Save a snapshot, then boot from it | Ready in 4 to 7 s, then about 2 s; last write present |
| Outbound allowlist | Enforced |
| Command on a stopped instance | 400 `invalid_request`; it stays stopped |
| Unknown id, bad key | 404, 401 |

Unlike boat, `/tmp/repo` and `/tmp/claude-config` survive every stop, fork and snapshot.

## What the adapter must do

- **Check the status before each command on a sleeping instance.** A command always
  wakes it, even with `auto_wake: false`. That setting covers preview requests only: the
  preview answered 409 and the instance stayed asleep. It takes up to a minute to apply
  (vendor docs); in one run a preview request sent soon after create answered 200, but a
  command had already woken that instance.
- **Put the swap file under `/root`.** `swapon` fails on `/`, which is an overlay. It
  works on `/root`, which is ext4.
- **Send large files in parts.** A request over 1 MB gets 413.
- **Read long output from a file.** Command output is cut at about 512 KB.
- **Install the missing tools.** pnpm, jq, gh, tmux, ffmpeg, unzip, claude and codex are
  not in the image. Bake them into a template once.
- **Choose a size for Large.** There is no 8 vCPU / 16 GB size; 8 vCPU starts at 32 GB.
- **Expect root.** Commands run as root by default, and PID 1 is not systemd.
- **Hide the `AGENT37_*` variables from the agent.** Each instance gets a managed token;
  its budget is 0 by default.

Not tested: a full Eva chat, the agent with real credentials, the desktop, or load.
