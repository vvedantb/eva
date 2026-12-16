# One line per task conversation

- Consecutive messages to and from one task now show as one line: "Messaged #83 Fix lint · View conversation" (Eva wrote first) or "Message from #83 Fix lint · View conversation" (the task wrote first). "View conversation" opens the existing read-only coordinator ↔ task thread. A project update between them does not split the line.
- A "[project-update]" wake and Eva's quiet reply are one line, "Project update · View". The dialog (web) or sheet (phone) shows the update, then Eva's reply.
- The "N updates · View" fold counts these merged lines. A run that merges into one line shows that line, not a fold.
- The line label never wraps: "Message from" keeps its width and a long task title truncates with an ellipsis.
- One rule for web and phone: `systemLines` in `@eva/shared` (`teammateMessages.ts`). `CoordinatorMessageLine` and the per-row "Messaged" line are deleted.
