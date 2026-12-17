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

The cap covers the whole variant. Spend already in `results.jsonl` and `errors.jsonl` counts against it, and `--prior-usd` adds spend recorded nowhere else. An attempt that ends without an SDK result is priced from its streamed usage. One attempt can take 30 minutes, so start Layer B in the background and poll its log.

Layer B needs:
- Linux with `unshare` (user and mount namespaces). The runner mounts a throwaway clone at `/tmp/repo`, so the agent sees the production path.
- `CLAUDE_CODE_OAUTH_TOKEN` or `ANTHROPIC_API_KEY`.
- The `claude` CLI on `PATH`.

The runner drops every `GH_*`, `GITHUB_*` and `CONVEX_*` variable. It sets the clone's origin to a path that does not exist, so nothing is pushed and no PR opens. It runs one case at a time, to limit memory use.

## Labels

A brief is "ui" when it asks for a change a user sees: a control, layout, style, copy or page behaviour. Rows marked `unclear` need a human spot-check.
