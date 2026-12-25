# Twenty more races found with TLA-ts model checking, round 7

Chat turns

- A message sent just before the agent continues by itself (a background agent ended) still runs. Before, the agent's own turn cancelled it.
- An automatic resume after a usage limit stays deleted once a person deletes it, and "Retry on another account" replaces it. Before, the work could run twice.
- A steer sent after a model switch no longer goes into the turn that still runs the old model.
- A steer the agent took just before its turn ended no longer runs a second time. The sandbox confirms it before it reports the end of the turn.
- A workspace restore now also holds agents without a daemon (OpenCode), and a second restore cannot start while one runs.

Sandbox, GitHub and automations

- Two chats in one sandbox no longer overwrite each other's attachments. Each turn writes its own files.
- An event that waits while its automation is switched off is cancelled. Before, it stayed queued and swallowed later events.
- Review comments sent by a run that someone cancelled are not sent again by the next run.
- A PR merged while "Send for review" finishes stays merged in Eva.
- A connector connected again while a disconnect finishes stays connected.
- A slow holder of a launch, token-refresh or preview lease no longer frees the next holder's lease, and two prewarms can no longer replace the same stale daemon at once.
- Reviewers, assignees and labels change one at a time (`github.setPullRequestMeta`). Before, two quick picks kept only the second.

Web and phone

- A line comment added while a PR review is submitted stays, a review or comment cannot be sent twice by reopening the popover, and pending line comments no longer follow you to another PR.
- The chat composer and the thread reply box lock while a message with files uploads or a reply sends. Before, text typed meanwhile was lost, and a second Enter could send the message twice.
- Deleting the open draft empties the New work form at once, so a draft loaded next is kept (web and phone).
- A late save of one queued message no longer closes the editor of another.
