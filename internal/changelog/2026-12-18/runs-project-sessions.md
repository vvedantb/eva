Stats Runs tab: a session run now counts under its project when the session belongs to one: a project's coordinator, its preview, or a task in it.

- Each run is tagged with its project when it is logged, and is tagged again when a session or task joins or leaves a project.
- The project usage query now reads only the project index.
- Removed the old `backfillLogProjectIds` migration. Run `tagTaskLogProjects` with `cursor: null` on prod to tag past runs.
