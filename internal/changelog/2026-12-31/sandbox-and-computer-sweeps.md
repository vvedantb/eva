# Smaller sandbox and computer maintenance reads

## Before
- Sandbox sweeps read every environment variable for each visible app and team.
- Every minute, computer maintenance read current heartbeats and inspected settled snapshots.

## After
- Provider settings use a small internal table updated with environment changes. Existing environments still work before the backfill.
- The offline check reads expired reports and checks computers that have no separate report yet.
- Snapshot maintenance caches deadlines independently of heartbeats. Workers check connectivity before acting.

## Research
- Five production apps needed 49,916 bytes per sweep. Team and app environment documents accounted for 35,016 bytes.

## Decisions
- Keep the provider values in their stored form and preserve repository overrides. Clear the derived rows on deletion.
- Preserve the 70-second offline threshold and check access on scope changes.
