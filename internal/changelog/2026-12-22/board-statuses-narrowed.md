# Old Board statuses leave the schema

## Before
- `code_review`, `business_review` and `cancelled` stayed in the `sessions.workStatus` validator, and readers mapped them, until `dataMigrations:b2Statuses` had run.

## After
- The validator accepts only `draft`, `todo`, `in_progress` and `done`. The mapping, its extra index reads and the migration are gone.
- Task activity lines still name the old statuses, because history rows mention them.

## Follow-ups
- Deploy only after `b2Statuses` has finished on production. Convex refuses the schema push while a row still holds an old value.
