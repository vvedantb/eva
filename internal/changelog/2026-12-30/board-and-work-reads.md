# Smaller board and Work list reads

## Before
- The default Work list fetched shared sessions and filtered out teammates' work on the client.
- The board fetched 30 cards per active or completed column and read empty run summaries.
- Checking for queued task runs opened the main chat of every candidate session.

## After
- The Work list reads the viewer's sessions by creator, including older rows with only an owner. The shared and everyone views retain their own visibility rules.
- Unfiltered, index-sorted In Progress and Done columns start with 12 cards. Later pages still request 30. Empty run summaries are skipped and new summaries start at the first run.
- Queued runs carry their session ID. A bounded migration indexes existing runs, with a fallback for older entries until they are indexed.

## Research
- In a 35-minute production sample, seven board page calls accounted for 485,650 bytes of database I/O and twelve session lists accounted for 373,100 bytes.
- Across six repositories the same 30 viewer sessions took 61,604 bytes of session reads instead of 106,260. Only 11 of the first 60 board cards had run timestamps.

## Decisions
- Keep larger pages for filters and in-memory sorts. Keep the review groups together.
- Verify the queued message belongs to the main chat before treating a task as active.
