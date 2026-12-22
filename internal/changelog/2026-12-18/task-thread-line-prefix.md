# Task thread line: "Messaged #125 Title · View", no muted preview

- `TaskThreadLine` (web and phone) drops the muted first line of the newest message. It reads "Messaged #125 Title · View" when Eva sent the newest row, and "Message from #125 Title · View" when the task did (`taskThreadPrefix` in `@eva/shared`, built on `conversationLinePrefix`).
- `taskThreadStatus` is deleted. "View" still opens the thread.
