# Drop the legacy Manager Ave schema

## Before

- `aveThreads` kept the AI Gateway run fields (`status`, `runId`, `runStartedAt`, `runMessageId`, `rerunRequested`, `cancelRequested`), and the `aveMessages` table stayed in the schema, so `migrations:clearLegacyAve` could clear them.

## After

- Removed `legacyAveThreadFields`, `aveMessageFields`, the `aveMessages` table and `migrations:clearLegacyAve`.
- Checked on prod before removal (19 December 2026): 0 `aveMessages` rows, and no `aveThreads` row with a legacy field.
