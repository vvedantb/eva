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

Claude Opus 5.6, medium effort. Baseline is `main` at `de2d72616`.

| | Baseline | v1 (this change) |
|---|---|---|
| Failure cases passed | 36 of 64 | 29 of 41 |
| Guard cases passed | 16 of 16 | 12 of 12 |

v1 stopped at the subscription limit: one failure case (`fix-the-gap-you-found`) has no v1 run and four have only two. All these cases were used for tuning, so this is not proof that v1 helps on new cases.

- Fixed: `short-fact` 0 of 4 to 3 of 3, `other-app-too` 0 of 4 to 3 of 3.
- Better but still failing, mostly on length: `explain-how-it-works` (282 to 172 words on average), `plan-without-extras` (413 to 233), `decide-for-me` (356 to 180), `explain-open-question` (288 to 205).
- `follow-up-after-merge` is unstable: 2 of 4 before, 1 of 3 after.
- Nine failure cases pass on the baseline in at least 3 of 4 runs. They are regression checks, not open faults.

The judge sees the reply, not the diff. Check code with `checks`.

The scores of the three coordinator cases are from before their prompt held the task table. Run them again.

Not run yet: the held-out cases, the replays, and `variants/v3.patch` (hard word limits and an example) and `variants/v4.patch` (v2's shorter wording, plus a reminder at the end of each turn). Both apply on top of v1.
