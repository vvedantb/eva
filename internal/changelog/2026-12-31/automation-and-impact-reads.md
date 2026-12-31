# Smaller reads for automation runs, Impact and chat

## Before
- Opening an automation fetched up to 50 runs. Hidden web tabs could also load activity and email previews.
- The Impact totals, leaderboard and PR chart each fetched overlapping session and pull request records.
- A chat with folded steps read the viewer's full profile to check one display preference.

## After
- Latest requests one run. Web and mobile page through history in groups of five. Eva's automation tools request only the runs they need.
- Impact computes the leaderboard and PR chart from the same records as the totals. The run chart subscribes separately to logs.
- Chat looks up the expanded activity preference through an index. With the preference off, a viewer with a cached access scope needs no profile read.

## Research
- Two busy automations read 147,307 bytes of run records for the old list and 6,710 bytes for their latest runs. These numbers exclude authorization and activity details.
- For the seven-day view across four production apps, the separate leaderboard and PR chart duplicated 729 document reads totalling 879,287 bytes.

## Decisions
- Check queued and running jobs independently of the visible page. Keep the 50-run history limit.
- Count unique PR URLs in the headline and individual occurrences in the chart. Exclude previous-period work from leaderboard totals.
