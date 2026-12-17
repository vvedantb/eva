# Project panel: opening a task from the Tasks list keeps the Tasks tab

- On the web, a click on a task in the project panel's Tasks list switches the chat to that task and leaves the panel on the Tasks tab. Before, the panel jumped to the task's Review tab.
- Other ways to open a task (a task link in the coordinator chat, a URL) still land on its Review tab, else its default tab.
- `useProjectTaskTabs` has `openKeepingPanelTab`, which opens the task on the current panel tab; the Tasks list uses it.
- The phone has no side panel: a task opens as its own chat screen, so it needs no change.
