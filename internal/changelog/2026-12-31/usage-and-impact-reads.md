# Smaller live Usage updates

## Before
- Stats loaded the entire Impact report to show cost per merged pull request. A new completion refreshed every log in the Usage period.

## After
- Usage counts distinct merged pull requests through a session index. All-time Impact and the leaderboard share one session scan per report.
- Web and mobile subscribe separately to historical and recent usage. Their totals, per-model costs and charts use the same local bucket boundary.

## Research
- Across six production repos the full period through December 30 read 7,322 logs and 3,899,480 bytes. The last day needed 34 logs and 16,484 bytes.

## Decisions
- Keep historical corrections live. The first load reads both intervals, while a completion in the recent interval refreshes only that part.
