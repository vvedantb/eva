# Working mark only while an agent turn is in flight

- Web project task tabs showed the "Working" glyph for every task in In Progress (its display status), with no agent running. Now a tab shows it only while that task's chat has a turn open (`projectTaskRunning`, `ProjectTaskView.running`).
- Web Projects sidebar rows and phone Projects List and Board rows lit up when any child task had an open or queued run, or the coordinator's sandbox started or stopped. Now they light only while the coordinator (Eva) has a turn open (`projectRunning(coordinatorTurnOpen)`).
- `ProjectTaskFacts` gains `turnOpen` (`hasOpenTaskTurn`); `ownedSessionActivity` gives a session's `turnOpen` and `busy` in one read. `runPending`, the Working group and `counts.working` keep their meaning.
