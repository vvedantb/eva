# Smaller chat and project reads

## Before
- Reopening older conversations loaded full tool output even when the transcript hid it. Project recaps also read every task to select the newest 20.
- Each chat subscription repeated profile and repository lookups. Listing task reports checked every task even when few had filed reports.

## After
- Recently visited chats and their recap tasks keep eligible activity details separately. Expanding a reply still loads the full log.
- Chat subscriptions reuse the viewer's repository access. Private sessions still check ownership, and sandbox callers retain their row restrictions.
- Project recaps use a last-turn index. Reports check the distinct tasks in the result against current access and project membership.

## Research
- In one production sample, message lists read 2.07 MB across 47 calls. One recap read 2.85 MB and one report list read 701 KB.
- A fixed sample of 447 messages across 37 chats contained 47 large inline activity logs.

## Decisions
- Limit the one-time migration to 200 chats and 20 recent assistant replies each. Scanning cold history would spend bandwidth on rarely opened conversations.
- Include tasks tied at the 20th timestamp before sorting by task number so recaps keep their previous ordering.
