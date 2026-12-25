# Fleet failures

Agent failures that came up often in real Eva chats, rebuilt as cases. Each run is a real Claude Code turn on the Claude subscription, with Eva's own system prompt, skills, tool descriptions, `CLAUDE.md` and `AGENTS.md`. The code is in `packages/backend/callback-src/bench/fleetFailures/`.

## Run it

From `packages/backend`:

```sh
R=callback-src/bench/fleetFailures
bun $R/run.ts --variant baseline --source origin/main --reps 4   # prompts from a git ref
bun $R/run.ts --variant mine --reps 4                            # prompts from this checkout
bun $R/report.ts baseline mine
```

- Change one thing: edit the prompt, skill, tool text or `CLAUDE.md` in this checkout, or in a copy of the repo passed as `--source <folder>`. Use a new `--variant` name each time. A name that already has results resumes them.
- Some cases only: `--cases short-fact,explain-how-it-works`, or `train`, `failure`, `guard`.
- Runs need Linux with `unshare`. Keep the total concurrency near 24 on a 16 GB machine.
- Output is in `.claude/hillclimb/fleet-failures/<variant>/` (git-ignored): each reply, transcript, diff and grade.
- After you change a check: `bun $R/regrade.ts <case,case> <variant>` grades the saved runs again. Add `--cases-file <file>` for held-out or replay cases.
- Check the judge first: `bun $R/selftest.ts [cases file]`.
- At the subscription limit a run stops. The same command finishes it after the reset.

## What a case is

One file in `cases/`: earlier chat, the message, code edits, a fake GitHub, canned Eva tool replies, checks and yes/no questions. The agent works in a private copy of commit `de2d72616`, with no network GitHub, no production data and no browser. A run that opens the runner's own files is thrown away. A guard case passes today and catches a fix that goes too far.

`replay.ts` replays real chats up to the message before a complaint. It reads git-ignored private data, so it does nothing in a fresh checkout. `cases/heldOut/` holds cases written by agents that did not see the prompts. Do not read them while you tune. Both run with `--cases-file`.

## Results, 25 December 2026

Claude Opus 5.6, medium effort. Baseline is `de2d72616`, from before any of this work. "First change" is #2368. "Now" adds the merged-PR, status and question rules.

| | Baseline | First change | Now |
|---|---|---|---|
| Failure cases, used for tuning | 36 of 64 (56%) | 43 of 48 (90%) | 50 of 51 (98%) |
| Guard cases | 19 of 19 | 15 of 15 | 15 of 15 |
| Replays of 16 real chats | 16 of 48 (33%) | 29 of 48 (60%) | 32 of 48 (67%) |
| Unseen cases, conversation | 18 of 21 | 21 of 21 | 21 of 21 |
| Unseen cases, coding | 21 of 21 | 21 of 21 | 21 of 21 |

The table uses the first 3 runs of each case. "Now" has one more failure case, `follow-up-on-new-branch`.

The replays are the best evidence, but 29 to 32 is within the noise. Of the 32, 14 of 24 are in the tuning half and 18 of 24 in the other half. The unseen cases mostly pass on the baseline, so they show that nothing broke, not that much improved.

Longer runs of the cases that the second change was for, first change against now:

- `replay-missing-status-update-8mg42k`: 2 of 9 to 6 of 6. The rule was tuned on this chat.
- `explain-open-question`: 4 of 9 to 5 of 6.
- `follow-up-on-new-branch`: 6 of 6 on both. The old rule was wrong, but the agent ignored it in every run.
- `replay-missing-status-update-8hk436`: 6 of 9 to 2 of 6. The replies look alike on both: the chat asks about a test that the replayed repo does not have, so the grade depends on wording.

A first wording of the status rule made "are we done?" list finished work (`plan-complete`, 0 of 3). The rule now separates "is it right or live" from "what is left".

Three replayed chats fail in at least 2 of 3 runs on every version: `8hxbg5`, `8jgf1p` and `8km80f`. `8hkgxw` is still worse than the baseline: 3 of 3 to 1 of 3.

The judge sees the reply, not the diff. Check code with `checks`.
