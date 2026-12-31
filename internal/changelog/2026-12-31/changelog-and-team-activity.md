# Smaller reads for What's New and team activity

## Before
- Opening What's New loaded up to 50 weekly reports and scanned all automations to find the publisher.
- A teammate's navigation refreshed the entire directory, including profiles unrelated to the change.

## After
- Web and mobile load five reports at a time. Show older updates loads the next page. The newest report lookup uses the same title index as the history.
- Only Activity subscribes to live locations. Members still shows the team directory, and other team tabs skip both queries.

## Research
- A 28-minute production sample included one 617,440-byte changelog list and 29 team directory calls using 450,474 bytes.
- The old publisher lookup read 28 automations. The history included 47 successful reports.

## Decisions
- Preserve the first publisher when older automations share the title. Restrict feedback to admins and the publisher.
- Keep the same membership check on both queries and fall back to legacy activity fields when a presence row is missing.
