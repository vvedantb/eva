# Wake the coordinator when a project task's turn ends

- When a chat turn of a project task ends (done or error), the coordinator gets a `turn_end` wake: `Task #N "title" (id) finished a turn. PR: <state>, CI: <state>. Last reply: <first 200 chars>`. The hook sits in `closeTurn`, so every way a turn ends passes it. A Stop, the coordinator's own chat and tasks outside a project do not wake it.
- Turn ends use the 2-minute batch window, so several share one coordinator turn. A turn that filed an ask adds no wake (the ask woke the coordinator).
- Delivery drops a turn-end line when a pending ask or failure of the same task, or a pending batch_done of its batch, already covers it. Only the newest turn end per task stays. Wake rows now carry `taskId` for this.
- CI comes from stored data only: the PR watch now saves `watch.ciState` (pending, green, red or none) at each read. Before the first read, or for a merged or closed PR, it shows "none".
- `COORDINATOR_RULES` has one new line: on a turn end, check the PR and CI state, and nudge the task or tell the person only when action is needed.
- The wake turn keeps `systemSender.kind: "projectUpdate"`, so the grouped "Messages from" line groups it like other wakes.
