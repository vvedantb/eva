# One "N updates" row between person messages

- Two or more automatic lines in a row now fold into one centered row: "5 updates · View". This covers "Messaged" and "Message from" lines, project updates, quiet Eva replies and status lines (PR check updates, automations, MCP sends). "View" shows each line below it as before; "Hide" folds them again.
- Never folded, and each one ends a fold: people's messages, full Eva replies, pinned questions, failures (`errorType`) and system alerts.
- A day or "NEW" divider no longer splits a fold. It shows above the fold row.
- A single automatic line keeps its own line. A single send reads "Messaged #20 Fix login · View message".
- One rule for web and phone: `findUpdateFolds`, `foldsIntoUpdates` and `foldDividerRow` in `@eva/shared` (`teammateMessages.ts`). The per-type grouping (`findSystemLineGroups`, `systemLineLabel`, the "Messaged" hover card and phone sheet) is deleted.
