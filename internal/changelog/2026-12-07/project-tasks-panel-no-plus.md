# Project Tasks panel: no "+" buttons

- The project's Tasks panel no longer has a "New task" "+" button. People ask Eva in the project chat for new tasks.
- Web: the "+" in the Tasks panel header is gone; `ProjectTasksPanel` and `ProjectSandboxPanel` drop the `onAskEva` prop. The "+" in the chat tabs row stays.
- Phone: the "+" on the first group header and board column, and the "New task" button in the empty state, are gone. The empty state shows "No tasks" only.
