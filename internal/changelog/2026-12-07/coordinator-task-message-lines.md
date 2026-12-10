# "Message from" lines and the coordinator ↔ task thread

- In a project task's chat, a message from the project coordinator now shows a centered line "Message from [Eva] Eva coordinator". It replaces the "via MCP" tag. This covers plain sends and answers to the task's question. Other via-MCP messages (Ave, automations, PR watch) look the same as before.
- A task's report or question now appears in the coordinator chat as its own message, with the line "Message from #<n> <task title>". Before, it reached the coordinator only inside a batched "[project-update]" prompt.
- Clicking the line opens a read-only thread over the chat (`?exchange=<taskId>`, in the same layer as subagent threads). The thread shows every message between that task and its coordinator, in both directions and in time order.
- The phone shows the same line. A tap opens the same thread as its own screen.
- Each of these messages carries a `coordinatorLink` stamp (project, task, direction), so the app knows who sent it. Before, `sentViaOrchestrator` did not say who sent a message. `projects.coordinatorExchange` reads the thread through a new `by_coordinator_task` index.
- Linked messages no longer show the stored user's name as a teammate's message, because Eva sent them, not that person.
