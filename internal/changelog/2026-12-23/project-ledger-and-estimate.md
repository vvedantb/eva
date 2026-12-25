# Project ledger with a time estimate

## Before
- Project Details had a task-count bar and one summary document. Nothing showed the order of events or when the project would finish.
- The Log already held every decision and answer in a project, but only in the Documents tab.

## After
- Details shows a ledger on web and phone: past decisions, answers, finished tasks and estimate changes, then Now, open tasks with their PRs, and Up next.
- A bar shows time passed against the coordinator's estimate. The lighter end is the likely finish window. It turns amber when the estimate has passed.
- New coordinator tool `update_project_estimate` (table `projectEstimates`, append-only). `update_project_summary` also takes `headline`, `now` and `upNext`.
- The rules live in `@eva/shared/projectLedger`; both apps read them through `useProjectLedger`.

## Decisions
- The estimate is a range with a reason, not one date, because a single date looks more exact than an agent can be.
- No bar before the first estimate, so the page never shows a made-up number.
- The timeline reads the Log, tasks and estimates directly. A separate event store would be a second source of truth.
- Changes, research and notes sit behind "Show all": a large project logs too many to scan.
- The task-count bar left Details, because two bars with different meanings side by side confuse. It stays in the Tasks panel.

## Follow-ups
- Existing projects show Now, Up next and the bar only after their coordinator's next update.
- Compare estimates with real finish dates once some projects are done.
