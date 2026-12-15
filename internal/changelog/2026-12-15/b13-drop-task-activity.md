# B13 part 2: drop the taskActivity table

Task activity lives in the chat now (B13, #1962). This removes the old table.

- Drops the `taskActivity` table, its `movedToChat` marker, the `taskActivityToChat` migration and `copyTaskActivityToChat`.
- Drops `backfillTaskCloseTimes` and `backfilledCloseTimes`, the last reader of the table.
- Removes the `focalTaskTimeline` load-test seed kind.

## Prod order

1. Deploy #1962 with the phone release.
2. `npx convex run dataMigrations:taskActivityToChat --prod`
3. `npx convex run dataMigrations:backfillTaskCloseTimes --prod` (on 15 December 2026, 693 closed tasks had no close time).
4. Clear the `taskActivity` table in the dashboard, then deploy this PR.
