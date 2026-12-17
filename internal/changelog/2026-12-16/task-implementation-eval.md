# Task implementation eval

## Before
- Nothing measured the prompt that runs a task. Prompt edits merged on reading alone.

## After
- `benchmarks/task-implementation/` holds the eval cases: task ids, labels and merged commits only. Brief text is fetched from prod at run time (`_agentTasks/evalInputs:getTaskEvalInputs`, read-only) into the gitignored `.claude/hillclimb/`.
- Layer A (`uiDetectorEval.ts`, free): scores `isUiImplementationTask` against 80 labelled real briefs. Baseline: precision 58%, recall 86%, specificity 47%.
- Layer B (`run.ts`, paid): runs the real implementation prompt with the production SDK options on a merged task, in a throwaway clone with no GitHub credentials and no reachable origin. It checks the end state (typecheck, commit, no push, no plan or media files, summary format, file overlap with the merged PR) and asks a Claude Sonnet 5.5 judge about scope, plain summary and whether the diff meets the brief.
- The spend cap covers every run of a variant: recorded spend counts, unfinished attempts are priced from streamed usage, and a finished run whose grading crashed is graded again, not run again.

## Research
- Pilot, 16–17 Dec 2026: 3 cases, $4.52 in total. Finished agent runs on Claude Opus 5.5 cost $0.67, $0.87 and $1.34 (70–222 s); judge calls cost $0.02–$0.04. One backend case passed every check.
- The same judge input gave different verdicts on two runs, so judge variance needs measuring before full runs.
- Briefs that ask the agent to push or merge conflict with the run's rules, and a summary can end up buried under the session's visual-change and "Not done" lists.

## Decisions
- IDs only in git, because briefs can hold client names and data. Rejected: committing anonymised copies, which go stale and need review.
- Throwaway local clone rather than staging Convex: it runs the same prompt and SDK options, and it cannot publish a branch or open a PR.

## Follow-ups
- Fix the substring match in `isUiImplementationTask`, then re-run Layer A.
- Leave out briefs that need prod data or Eva tools from Layer B, or stub those tools.
