# Chat shows model and reasoning changes

## Before

- Only a change of provider left a mark: a chip with the new model, on the web only.

## After

- A status line above the message that made the switch shows what changed: "Reasoning changed from Medium to High", "Model changed from Opus to Sonnet".
- The "Handed off from" line of a provider switch shows each provider's icon before the model name. Lines saved before this change stay as text.
- Status lines have no divider lines at the sides. Only "NEW" keeps them, because it marks a place in the chat.
- Web and mobile share the rule (`findModelSwitchLines` in `@eva/shared`).

## Decisions

- The provider chip is gone. A provider switch keeps its "Handed off from" status line, so one switch has one mark.
- Simpler chat activity hides the lines, as it does other status lines.
- Rejected: a note under the message bubble. It read as part of the message, not as a status.
- A message with no stored level counts as the default level of its model, because the server omits defaults.
- An automatic message has no line. The next message from a person shows the switch.
