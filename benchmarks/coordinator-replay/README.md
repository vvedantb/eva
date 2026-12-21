# Coordinator replay eval

This eval checks that a project coordinator still knows earlier decisions after Claude Code compacts its history.

`probes.json` holds the person messages and the expected behaviour. The chat history stays in prod. Put it in `.claude/hillclimb/coordinator/chat.local.json` (messages of one coordinator chat: `t`, `role`, `content`, `sentToTask`, `alert`, `act`) and the project summary in `summary.local.md`. Git ignores both.

## Run

From `packages/backend`:

```sh
bun callback-src/bench/coordinatorReplay/run.ts --variant baseline --budget-usd 12
bun callback-src/bench/coordinatorReplay/run.ts --variant v1 --window 150000 --budget-usd 20
```

- `baseline` keeps the 400k window; `v1` sets `AUTO_COMPACT_WINDOW_TOKENS` to `--window`.
- A run counts only when its compaction state matches the variant: `v1` must compact, `baseline` must not.
- Other flags: `--reps 2`, `--only <probeId>`, `--model sonnet`, `--judge-model opus`, `--target-tokens 220000`, `--per-run-cap-usd 2`.
- The agent runs read-only in a snapshot of the repo, with the Eva MCP stub in coordinator mode. Every tool call fails, and the judge is told so.
- Results go to `.claude/hillclimb/coordinator-replay/<variant>/`.
