# Coordinator chat: task cards on create only

- The coordinator chat shows a full task card only when a turn creates or starts a task (`create_task`, `create_tasks_batch`, `start_task`, `retry_task`).
- A task the coordinator only messaged (`send_chat_message`, `merge_task_into`) joins one system line per turn: "Messaged #641, #643". Each number opens that task's tab on web and its chat on the phone.
- A task with a card in a turn does not also show on that turn's line. A start after a message in the same turn turns the message into a card.
- Backend: `projectChatTaskLinks.messaged` marks a message-only link; `linkTaskToTurn` takes `kind`; `projects.listChatTaskCards` returns `kind` per link. Old links have no flag and keep their card.
- Shared: `projectChatTaskOutputs` and `projectChatMessagedTasks` in `@eva/shared/projectView` hold the card-or-line rule for web and phone.
- The line reuses the "Message from" system-line row and link style (`SystemLine`, `SystemLineLink`), with no "View message".
