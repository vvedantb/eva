# Keyword heuristics, the panel layout model and scope check removed

## Before
- A keyword list decided whether a task prompt told the agent to locate the UI control first. Its own eval (17 December) gave 85% precision and 92% recall.
- When Jev found nobody to ask, word overlap picked teammates, so common words sent questions to the wrong person.
- `render_ui` paid Jev to choose a layout. It dropped blocks in 12 of 85 production panels, and code appended them at the end.
- A regex read automation findings. A code fence inside a suggested fix lost the whole report.
- Scope check sat behind an experimental setting that no user had on.

## After
- Every task prompt holds the locate step, worded "If this changes a visible control". The agent decides.
- When Jev finds nobody, `askRouted` returns the candidate list and the agent chooses.
- `composeChatUiPanel` is a pure function: neighbouring metrics share a grid, neighbouring buttons or badges share a row, the rest stacks in the given order. The `prompt` input is gone.
- Findings use `outputSchema` and one Zod schema (`parseFindingsReport`). The run summary lists the findings as text, so emails and PR comments hold no raw JSON. An empty report no longer shows a parse warning.
- Scope check is deleted: backend, chip, setting and docs. The PR review keeps its lockfile and generated-file filter, now in `_prReview/prompt.ts`.

## Decisions
- One invalid finding makes the whole report unreadable, instead of a silent skip. The run then shows the raw report and the existing warning.
- Merge risk stays as it is. Jev could judge it, but only after a comparison on labelled pull requests.
- `messages.scopeCheck`, the stored `scopeCheck` flag and `chatUiPanels.prompt` stay optional in the schema, because production rows hold old values.

## Follow-ups
- After the deploy, run `npx convex run dataMigrations:dropScopeCheckAndPanelPrompt --prod`. Then remove the three fields and the migrations.
