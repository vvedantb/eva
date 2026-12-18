# Task implementation eval

This eval measures the prompt that runs a task (`buildImplementationPrompt` in `packages/backend/convex/_agentTasks/prompts.ts`).

`cases.json` holds task ids, labels and merged commits only. The task text stays in prod. `fetchBriefs.ts` reads it at run time into `.claude/hillclimb/briefs.local.json`, which git ignores. The run output in `.claude/hillclimb/` holds task text too, so git ignores it as well.

## Layers

| Layer | What it checks | Cost |
|---|---|---|
| A: UI detector | `isUiImplementationTask` against 80 labelled real briefs. It reports precision, recall, specificity and false-positive rate, for the sample and weighted to the prod mix. | Free (no model call) |
| B: implementation runs | The real prompt and production SDK options on merged tasks. Each run starts from the merged PR's parent commit. It checks typecheck, commit, no push or PR, no plan or media files, summary format and file overlap with the merged PR. A Claude Sonnet 5.5 judge scores plain summary, scope and whether the diff meets the brief. | About $1–2 per run (Opus 5.5), plus about $0.05 per judge call |

## Run

From `packages/backend`:

```sh
bun callback-src/bench/taskImplementation/fetchBriefs.ts          # needs a prod deploy key; read-only
bun callback-src/bench/taskImplementation/uiDetectorEval.ts       # Layer A
bun callback-src/bench/taskImplementation/run.ts --budget-usd 7   # Layer B; stops before the cap
```

Flags for `run.ts`: `--reps 1`, `--only <taskId>`, `--variant baseline|v<N>`, `--timeout-s 1800`, `--prior-usd 0`, `--model opus|sonnet` (default opus), `--judge-model opus|sonnet` (default sonnet). Each variant runs in its own folder. Layer A takes `--variant`.

### Spend

- The cap covers the whole variant. Spend already in `results.jsonl` and `errors.jsonl` counts against it, and `--prior-usd` adds spend recorded nowhere else, such as a smoke test.
- The SDK reports `total_cost_usd` only in its final result. An attempt that ends without one (timeout, crash) is priced from its streamed per-call usage, at Claude Opus 5.5 list prices (claude-api skill, Current Models, cached 3 November 2026). Cache writes use the 1-hour rate (2× input), the higher of the two write rates, so the estimate does not undercount spend.
- When grading crashes after the agent finished, the attempt goes to `errors.jsonl` as `grader_error`, with its agent cost. The next run grades it again from the saved transcript and workspace, and does not pay for the agent twice.
- One attempt can take 30 minutes, so start Layer B in the background and poll its log.

### Judge

- The Claude CLI's `--json-schema` rejects the draft 2020-12 `$schema` key that Zod adds, so the runner removes the key.
- The rubric tells the judge that the run's rules forbid pushing, opening or merging a PR, and running tests, lint or a dev server. It also says the run has no prod data or Eva tools. Briefs that depend on prod data are not fair Layer B cases.

Layer B needs:
- Linux with `unshare` (user and mount namespaces). The runner mounts a throwaway clone at `/tmp/repo`, so the agent sees the production path.
- `CLAUDE_CODE_OAUTH_TOKEN` or `ANTHROPIC_API_KEY`.
- The `claude` CLI on `PATH`.

The runner drops every `GH_*`, `GITHUB_*` and `CONVEX_*` variable. It sets the clone's origin to a path that does not exist, so nothing is pushed and no PR opens. It runs one case at a time, to limit memory use.

## Labels

A brief is "ui" when it asks for a change a user sees: a control, layout, style, copy or page behaviour. Rows marked `unclear` need a human spot-check.
