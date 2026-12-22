# Phone Stats: every web chart

## Before
- The phone Stats tab drew only "Runs over time" (Impact) and "Cache hit rate" (Usage). A comment said the web's other charts were left out on purpose.

## After
- Impact, in the web's order: Activity heatmap (tasks completed per day over the last year, with total and streaks), the KPIs, PRs shipped over time (bars), Merged by Eva (share of merged PRs Eva opened, from GitHub), Runs over time, Session to PR and Top contributors.
- Usage: Spend over time, stacked bars by model with a legend when there is more than one model (not for "All time", as the web).
- `StatsLineChart` is now `StatsChart` with `variant: "line" | "bar"`. The heatmap is `ActivityHeatmap`; Merged by Eva is `EvaMergeShare`, loaded with `useActionResult`.
- `buildUsageSeries`, `heatmapLevels` and `activityStreaks` move from the web into `@eva/shared/statsCharts`; the web imports them from there.
- The phone shows no hover tooltips, so per-point values are not shown; the y axis has three labels.
