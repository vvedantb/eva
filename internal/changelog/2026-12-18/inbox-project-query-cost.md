# Reduce Inbox and project list reads

- The Inbox scans up to 300 eligible read records per repository, shares the notification scan and reuses project lookups. Older relevant conversations can now appear when nested records previously filled the scan.
- Project status lists fetch open questions together and skip session lookups for completed tasks. The scheduler retains its full run state.
- After deployment, run dataMigrations:indexNestedChatReads through dataMigrations:run to index existing nested reads. Unindexed records still use the original ownership check.
