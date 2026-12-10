# Terminal-Bench: does Eva help or hurt Claude?

This runs Terminal-Bench 2.0 through Harbor. Every arm uses the same tasks, model, effort and Claude Code CLI version (`CLAUDE_CODE_VERSION`).

## Prerequisites

- Docker with the `docker compose` plugin, plus Node 20+, pnpm deps installed, and `uv`.
- `CLAUDE_CODE_OAUTH_TOKEN` (from `claude setup-token`) or `ANTHROPIC_API_KEY` in your shell.

## Commands

```sh
cd benchmarks/terminal-bench
uv run python run.py                      # 20-task subset x 3 trials, all arms
uv run python run.py --arms vanilla,eva   # some arms only
uv run python run.py --full               # all 89 tasks x 5 trials, leaderboard rules
uv run python report.py                   # markdown table from ./jobs
```

`run.py` builds `dist/` first. Flags: `--model` (default: Eva's `DEFAULT_AI_MODEL`), `--effort`, `--n-concurrent` (trials at once per arm, default 1; all arms run at the same time, so total containers = arms × this), `--no-resource-limits` (for hosts where Docker cannot set CPU or memory limits; not valid for the leaderboard).

## Arms

| Arm | What it isolates |
|---|---|
| `vanilla` | Harbor's own `claude-code` agent. This is the baseline. |
| `eva` | Every Eva layer on, as in a session chat. |
| `eva-no-system` | Eva without its system prompt (`CHAT_STATIC_INSTRUCTIONS`). |
| `eva-no-wrapper` | Eva without the message wrapper (dev server, runtime and branch rules). |
| `eva-no-mcp` | Eva without the eva MCP tools (an offline stub serves the real tool list). |
| `eva-no-skills` | Eva without the always-installed system skill stub (`eva-setup`). |
| `eva-sdk-only` | Eva's SDK options and hook only, with all four layers off. |
| `eva-verify` | `eva` plus the candidate "verify before finishing" prompt (`VERIFY_BEFORE_FINISH_INSTRUCTION`). Not in production. |
| `eva-plan` | `eva` plus the candidate "plan multi-step tasks first" prompt (`PLAN_STEP_INSTRUCTION`). Not in production. |

Placeholder repo, branch and port values are in `packages/backend/callback-src/bench/placeholders.ts`.

## Cost

The subset is 9 arms x 20 tasks x 3 trials = 540 agent runs. The full set is 9 x 89 x 5 = 4,005 runs. Every run spends model tokens. A subscription token can hit its usage limits. Start with `--arms vanilla,eva`.
