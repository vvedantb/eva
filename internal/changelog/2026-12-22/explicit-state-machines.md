# Four hidden state machines made explicit

## Before
- A sandbox start used two flags (`sandboxSetupPending`, `sandboxServicesPending`) that could stay set after the start failed, stopped or was replaced.
- A project task used two timestamps (`approvedAt`, `handedToCoordinatorAt`) for its hand-off, and each caller cleared them by hand.
- The preview, Editor/Computer and custom tab panes each kept their own loading, error and retry flags.
- The document interview had no way forward after an error, on web or phone.

## After
- `sandboxStartup` holds one value: `setup`, `services` or `linked_repos`. Each status that is not active clears it.
- `handoff` holds one value: `with_coordinator` or `ready`. `workStatusPatch` is the one place that changes it with the work status.
- The three panes share `sandboxPage.ts`. A newer load cancels the older one.
- Web and phone share `@eva/shared/docInterview`. A failed step shows Retry, and Clear asks the first question again.
- A task handed over a second time wakes the coordinator again.

## Decisions
- Old fields stay in the schema until the migration has run, because removing them first would reject existing rows.
- The default wake key is unique per hand-over, because wake keys are de-duplicated for ever.

## Follow-ups
- After the deploy, run `npx convex run dataMigrations:collapseSessionStateFlags --prod` once.
- Then remove the old fields and the fallback in `taskHandoff`.
