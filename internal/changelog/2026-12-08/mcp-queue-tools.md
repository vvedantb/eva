# MCP queue tools: task and project chats

- `list_queued_messages`, `edit_queued_message`, `reorder_queued_messages` and `cancel_queued_message` failed with "Server Error" on every quick task and project chat. Prod logs showed the cause: `queuedMessages:listByParent` rejected the task or project id (ArgumentValidationError; the parent must be a session or session chat id).
- `queueParentId` now passes the session the task or project owns. The server maps it to that session's Main chat, which is the chat's queue. With no session yet, the queue reads as empty.
- `cancel_queued_message` now defaults to the current chat when no chat is named, like the other three queue tools.
- A new project wake takes back older wakes still waiting in the coordinator queue and carries their lines. Before, a wake queued before a Stop stayed held (Stop holds older messages until Steer) while newer wakes ran past it, so a handled update looked pending. A wake the person edited stays as it is.
