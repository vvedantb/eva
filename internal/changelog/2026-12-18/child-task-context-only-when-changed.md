# Child tasks get rules, summary and repo prompt only when changed

- A child task turn sends the task rules, project context and summary, and repo System Prompt in full on the first turn and when the text changed. Later turns get one line that names the unchanged blocks and says how to reload them.
- Full resend when no record exists, a compaction or "Earlier context lost" notice came after the last delivery, the model is not Claude, a non-Claude turn ran in between, 30 or more replies passed, or the turn was restaged.
- Shares the #20 mechanism: `coordinatorContext.ts` now holds one `HeldContext` record (`heldContext`, `claimedHeldContext`) for coordinators and child tasks. The `coordinatorContext` chat field gains optional `rulesHash`, `briefHash` and `repoPromptHash`.
- The task description is unchanged.
