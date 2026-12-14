# Quick Tasks: column counts stop at 99+

- `countQuickTasks` reads a column's filtered stream (`columnStream`, the same one `listQuickTaskPage` pages) only until one task past `QUICK_TASK_COUNT_CAP` (99), and the header shows "99+". It used to read up to 4,000 full tasks per column on every visit, and re-ran whenever any of them changed. A sparse filter still stops at `MAX_ROWS_READ` rows, and its count shows as a lower bound ("12+").
- `quickTaskColumnSize` and `quickTaskCountLabel` (`@eva/shared/quickTaskColumns`) format the header for the web board, the web list and the phone list. The phone's `FoldHeader` takes `capped` and shows "99+"; before, it showed a capped count as exact.
