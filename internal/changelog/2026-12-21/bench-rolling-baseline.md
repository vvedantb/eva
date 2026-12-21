# Benchmarks compare with main's last 5 runs, not just the last one

## Before

- `report.mjs` compared each metric with the median from main's last cached run alone. One fast main run (6.38 ms for `mcp.list`, against a normal 7.6 to 10 ms) made every following PR fail the 3 ms growth limit.

## After

- Each run's output stores `history`: the last 5 medians per metric. "Median change" now compares with the median of that history.
- Old baseline files without `history` fall back to their single median, so the first main run after this change starts the history.
