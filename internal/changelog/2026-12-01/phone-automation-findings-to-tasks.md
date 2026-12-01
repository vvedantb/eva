# Phone automations: turn a run's findings into tasks

- With an automation's Actions on, a phone run now lists its findings as the web `FindingsList` does: worst first, the severe ones ticked unless already a task or a likely duplicate, Select all, each one opening to its description, files and suggested fix, "Task created" and "Looks like task #N" links, and Create Tasks or Create & Run (`automations.createTasksFromFindings`).
- The selection rules move from the web (`findingsTriage.ts`, now a re-export) to `@eva/shared/automationFindings`; `sortFindings` copies and sorts, which works where `toSorted` does not.
