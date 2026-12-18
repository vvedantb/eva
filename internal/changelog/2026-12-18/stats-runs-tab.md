# Stats Runs tab replaces By type and By project

## Before

- Stats had two ledger tabs, By type and By project, listing the same completions grouped two ways. By type folded every project into one "Projects" group.

## After

- One Runs tab (web and phone): a "Projects" section with one group per project, then a "Not in a project" section with one group per type (Sessions, Quick Tasks, Automations). Each section shows its subtotal; groups sort by spend within a section. Search matches run or project title.
- `logs.list` returns `{ logs, projects }` (project ids and titles); `logs.listByProject` is deleted.
- `groupRuns` in `@eva/shared/usageLogs` replaces `groupLogsByType` and `groupKeyFor`.
- Old `settings/logs?view=type|project` links open the Runs tab.

## Decisions

- Two headed sections rather than one list with badges: the user picked sections so project and type groups stay clearly apart.
- Runs stays its own tab, not inside Usage, so the full completion list loads only on demand.
