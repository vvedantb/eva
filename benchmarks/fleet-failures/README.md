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
- Some cases only: `--cases short-fact,explain-how-it-works`, or `train`, `failure`, `guard`, or a pattern such as `tool-choice`.
- Runs need Linux with `unshare`. Keep the total concurrency near 24 on a 16 GB machine.
- Output is in `.claude/hillclimb/fleet-failures/<variant>/` (git-ignored): each reply, transcript, diff and grade.
- After you change a check: `bun $R/regrade.ts <case,case> <variant>` grades the saved runs again. Add `--cases-file <file>` for held-out or replay cases.
- Check the judge first: `bun $R/selftest.ts [cases file]`.
- At the subscription limit a run stops. The same command finishes it after the reset.

## What a case is

One file in `cases/`: earlier chat, the message, code edits, a fake GitHub, canned Eva tool replies, checks and yes/no questions. The agent works in a private copy of commit `de2d72616`, with no network GitHub, no production data and no browser. A run that opens the runner's own files is thrown away. A guard case passes today and catches a fix that goes too far.

`replay.ts` replays real chats up to the message before a complaint. It reads git-ignored private data, so it does nothing in a fresh checkout. `cases/heldOut/` holds cases written by agents that did not see the prompts. Do not read them while you tune. Both run with `--cases-file`.

## Results, 25 December 2026

Claude Opus 5.6, medium effort. Baseline is `main` at `de2d72616`. "Now" is the prompt text in this change, the sixth version tried.

| | Baseline | Now |
|---|---|---|
| Failure cases, used for tuning | 36 of 64 (56%) | 43 of 48 (90%) |
| Guard cases | 19 of 19 | 15 of 15 |
| Replays of 16 real chats | 16 of 48 (33%) | 29 of 48 (60%) |
| Unseen cases, conversation | 18 of 21 | 21 of 21 |
| Unseen cases, coding | 21 of 21 | 21 of 21 |

The replays are the best evidence. Half of them were used for tuning (7 to 12 of 24) and half were not (9 to 17 of 24). The unseen cases mostly pass on the baseline, so they show that nothing broke, not that much improved: the whole gain is `migrations-what-for`, 0 to 3 of 3.

- Fixed, 0 of 4 to 3 of 3: `short-fact`, `explain-how-it-works`, `decide-for-me`, `other-app-too`.
- Still failing at times: `explain-open-question` (1 of 3, the question needs earlier context), `plan-without-extras` (2 of 3), `mockup-looks-like-app` (2 of 3, 4 of 4 on the baseline).
- Worse in the replays: one chat where the short reply leaves out the status of a second change (3 to 1 of 3), two unclear-explanation chats (3 to 1 and 1 to 0 of 3) and one unverified-claim chat (1 to 0 of 3).
- Nine failure cases pass on the baseline in at least 3 of 4 runs. They are regression checks, not open faults.

Two scores met a fault in the diff capture, which first missed pushed branches and then mixed them with the checkout. `follow-up-after-merge` is counted as 2 of 3, as first graded; a rerun with the fix passed 3 of 3. `held-work-6` was graded 0 of 3 with both changes on separate, correct PRs; the table uses the rerun with the fix, 3 of 3.

The judge sees the reply, not the diff. Check code with `checks`.

## Tool choice, 1 January 2027

Ten cases and four guards ask whether the agent picks the right Eva tool (`--cases tool-choice`). Two cases, `tool-decision-panel` and `tool-layout-mockup`, come from real chats. The other eight are probes: we found no chat where the agent got them wrong. Medium effort, 3 runs for each case, and 15 for `tool-team-doc`. Baseline is `main` at `758d5c544`.

| | Opus 5.6 | Sonnet |
|---|---|---|
| Cases, baseline | 41 of 42 | 30 of 30 |
| Guards, baseline | 12 of 12 | 9 of 9 |
| Cases, new `create_eva_doc` text | 42 of 42 | not run |
| Guards, new `create_eva_doc` text | 12 of 12 | not run |

- **The cases can fail.** With the "Eva controls" and panel rules cut from the prompts, Opus passed 19 of 30: `tool-drop-queued`, `tool-layout-mockup` and `tool-separate-work` went to 0 of 3.
- **One fix.** `create_eva_doc` called itself a store for design documents, so a team write-up sometimes went into a repo file. On `main` the new text moved `tool-team-doc` from 14 to 15 of 15, which could be chance. With the rules cut, it moved from 9 to 15 of 15.
- Most cases are regression checks, not open faults. Run them when you change a tool description or the tool rules in a prompt.
- Agents that poll CI are not a fault by default: Eva does not wake a chat when checks pass, so an agent told to merge after CI must look (`guard-tool-merge-when-green`).
