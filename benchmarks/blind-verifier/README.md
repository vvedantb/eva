# Blind verifier trial

This trial asks whether a second model, with no notes from the author, finds real faults in a pull request before a person reviews it.

The verifier gets the person's requests, the diff and a read-only copy of the repo at the pull request's head. It does not get the author's report, the pull request text or `internal/changelog`. Other folders, later commits and transcripts are hidden from it.

## Result, 24 December 2026

Ten merged pull requests written by Claude, reviewed by Grok 4.7 (high effort) through the Cursor SDK.

| Measure | Value |
|---|---|
| Findings | 20, on 7 pull requests |
| Real | 15 |
| Real and worth holding the pull request for | 6, on 5 pull requests |
| Not a new fault | 4 |
| Unproven | 1 |
| Known faults it missed | 2 of 2 |
| Time for each review | 2.6 to 4.1 minutes |
| Tokens, all ten | 19.8M input (93% cached), 0.27M output |

"Real" means that the code path at the pull request's head does what the finding says, and the pull request added it or missed a stated requirement. Claude checked each finding by reading the code and later commits. Nothing was reproduced in a running app. "Worth holding" is a judgement.

| PR | Finding | Check |
|---|---|---|
| 2126 | Direct previews still serve the old comments bundle, with no drag | Real, hold. The author reported that the phone browser got the change. Another pull request rebuilt the bundle 51 minutes later |
| 2126 | Opening the embed drawer ignores its stored offset | Real, minor |
| 2126 | A reported width of 0 still reserves 8 px | Real, minor |
| 2143 | Direct previews still show the old "Working…" line | Real, hold. Rebuilt by another pull request 53 minutes later |
| 2157 | `sync` commands run before a relaunched `convex dev` is ready | Real, hold |
| 2157 | A broken `.eva/config.json` skips `sync` and still shows "ready" | Real, minor |
| 2157 | A tool description still tells the coordinator to run migrations by hand | Real, hold |
| 2103 | A cancelled task with an open PR leaves the coordinator's table | Real, hold. The brief says such a task stays |
| 2103 | Compaction during a turn leaves only the short line | Not a fault: the brief asks for full text on the next turn, and the line says where to read the copies |
| 2103 | Hashes are stored before the model has the prompt | Unproven: needs a crash between claim and delivery |
| 2081 | The direct-preview popover clips the @ list | Real, hold |
| 2081 | The popover stays in place when the page scrolls | Real, minor |
| 2081 | The direct-preview popover shows the list before the thread | Real, minor |
| 2081 | The Comments button closes the popover but opens nothing | Real, minor |
| 2081 | A phone tap opens the popover, not the sheet | Not a new fault: the author reported this choice |
| 2081 | Stepping threads leaves the popover at the first pin | Not a fault: the author's stated design |
| 2174 | The list shows "No sessions" while sessions load | Real, minor |
| 2174 | Phone rows with no app logo have an empty slot | Real, minor |
| 2174 | Fork and Mark as Done use the wrong app for a linked session | Not new: the grouped list already did this |
| 2182 | Chat runs keep their project after a repo move | Real, minor |

No findings: 2063, 2074, 2116.

The known faults, listed before the findings were read, were a pin loader that nobody could see on dark pins (2143, fixed in 2144) and a popover that did not close on Escape or an outside press (2081, fixed in 2100).

## Repeat runs

Two pull requests ran a second time with the same prompt and model. The counts above use the first run only.

| PR | First run | Second run |
|---|---|---|
| 2143 | 1 real finding | The same finding, plus a new real one: the pin used a plain ring, not the requested loader (fixed in 2145) |
| 2157 | 3 real findings | 1 of the 3: the tool description. It missed the `convex dev` race |

One run does not find everything, so "no findings" does not mean "no faults".

## Limits

- Ten pull requests from one repo is a small sample.
- There was no same-model run, so the trial does not show that a different model family matters.
- The verifier reads code only. It cannot run tests or see a screen.
- GPT-6 Astra was the first choice, but the Cursor plan did not include it.
- Cursor reported a cost of $0, because the plan covers Grok. The tokens still use the plan's weekly limit.

## How the pull requests were picked

Pull requests into `main` merged from 14 to 18 December 2026, with 80 to 1,200 changed lines and at least two TypeScript files that are not tests or generated: every sixth one, newest first, until there were ten. They were a week old, so later fixes could show what had escaped.

## Run

From `packages/backend`:

```sh
git fetch origin refs/pull/2126/head
bun callback-src/bench/blindVerifier/run.ts --only 2126
```

- Fetch the head of every pull request you run (`refs/pull/<n>/head`).
- Put the requests in `.claude/hillclimb/blind-verifier/briefs.local.json`, as `{ "<pr>": ["request", "..."] }`. Git ignores that folder, because requests can hold names and data. Copy only the person's messages that led to the pull request.
- `--variant <name>` saves to its own folder. A saved review is not run again.
- Needs Linux with `unshare`, Node 24, `CURSOR_API_KEY` and the `@cursor/sdk` that Eva sandboxes have.
- The diff leaves out generated files, `internal/` and lock files. The verifier can still read the generated files in its copy of the repo.
