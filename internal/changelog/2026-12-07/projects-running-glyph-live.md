# Projects list: running glyph only while an agent runs

- The web Projects sidebar and the phone Projects List showed the animated "Working" glyph whenever a task was In Progress, even with no agent running. Now it shows only while a child task's run is open or queued, or the coordinator chat has a turn open.
- `projects.listStatusesForRepo` returns `running` (`projectRunning` in `@eva/shared/projectStatus`, from each task's `runPending` and the coordinator's busy state). `projectListLeadingMark` in `@eva/shared/projectView` picks the row's leading mark for both apps.
- The "In Progress" stage pill and `counts.working` keep their meaning.
