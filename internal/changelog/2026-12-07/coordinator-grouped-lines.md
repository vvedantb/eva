# Grouped lines for messages to and from tasks

- The coordinator chat now shows what the coordinator sends. Each `send_chat_message` to a task keeps a copy in the coordinator chat (`messages.sentToTask`). Consecutive copies show as one line: "Messaged", stacked task number chips, then "#20, #22" ("4 tasks" past three). Hover or click on web, or tap on the phone, lists each task, the text sent and an "Open task" link.
- Consecutive "Message from #n" lines and the wake-up turn they cause merge into one line: "Messages from #21, #22 · View". "View" expands each message's own line, each with its own "View message".
- The wake-up turn now has its own sender (`systemSender.kind: "projectUpdate"`) and shows "Project update" in place of "Message via MCP".
- Grouping and labels live in `@eva/shared/coordinatorExchange` (`findSystemLineGroups`), so web and phone show the same groups in every chat. A day or "NEW" divider ends a group.
- Not covered: `create_task` and `retry_task` add no "Messaged" line.
