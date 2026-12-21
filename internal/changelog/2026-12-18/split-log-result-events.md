# Log raw results move to their own table

## Before

- Every `logs` row held the full raw result JSON. `usage.summary` and `logs.list` read whole rows, so All apps over 90 days or all time hit Convex's 16 MB read limit (Axiom: `usage:summary` and `logs:list` failures in prod from 22:42 on 18 December 2026).
- `usage.summary` stopped at 5,000 rows per app, so all-time spend was undercounted.

## After

- New table `logResultEvents` (`logId`, `rawResultEvent`). All writes go through `insertLog` in `convex/_logs/resultEvents.ts`; `deleteLog` removes both rows.
- `logs.list` and `usage.summary` return only the usage columns. `logs.getByEntityId` and `logs.getByProjectId` still return `rawResultEvent` (side table, else legacy column) for the context-window meter.
- `usage.summary` reads every row in range; the 5,000-row cap and its "truncated" note are gone. Usage and Runs totals now match (local check: $37,884.13 all time, all apps).
- Migration `dataMigrations:splitLogResultEvents` copies each row's JSON across, fills missing usage columns, then clears the column. Local run: 12,603 rows.

## Follow-ups

- Run on prod: `npx convex run dataMigrations:run '{fn:"dataMigrations:splitLogResultEvents"}' --prod`. Until it finishes, long ranges keep failing.
- After it finishes, drop `rawResultEvent` from `logFields` and the legacy fallback in `readResultEvent`.
