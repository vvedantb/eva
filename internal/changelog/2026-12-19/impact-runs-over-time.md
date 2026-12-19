Stats Impact tab: "Runs over time" replaces "Activity over time". It is a stacked area chart of completed runs per bucket, split by run type: the four largest types, then "Other".

- `analytics.getActivityTimeline` now returns only `prsShipped` and `runsByType` (from `logs.entityType`). It no longer reads tasks, task runs or last-seen times, because nothing used those fields.
- `ActivityTimelineChart.tsx` is renamed to `RunsOverTimeChart.tsx`.
