# Blind verifier trial on ten merged pull requests

## Before
- Eva's agents check their own work. Nobody had measured what a second model, without the author's notes, would find.

## After
- `benchmarks/blind-verifier/` holds the cases, the results and how to run them. The runner is in `packages/backend/callback-src/bench/blindVerifier/`.
- The verifier sees the requests, the diff and a read-only copy of the repo. The author's report, the changelog, later commits and transcripts are hidden from it.

## Research
- Grok 4.7 made 20 findings on ten pull requests written by Claude. 15 are real, and 6 of those were worth holding the pull request for.
- It missed both faults that were known to have escaped. Both needed someone to look at or use the screen.
- Two pull requests ran twice. One repeat found an extra real fault and the other found one of three, so one run does not find everything.
- Each review took 2.6 to 4.1 minutes.

## Decisions
- Trial only: no product change, and nothing blocks a pull request.
- Requests stay in the git-ignored `.claude/hillclimb/`, because they can hold names and data.
