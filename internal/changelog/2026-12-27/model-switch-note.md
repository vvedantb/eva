# Chat shows model and reasoning changes

## Before

- Only a change of provider left a mark: a chip with the new model, on the web only.

## After

- A note under the message that made the switch shows what changed: "Medium → High", "Opus → Sonnet".
- Web and mobile share the rule (`findModelSwitchLabels` in `@eva/shared`).

## Decisions

- The note replaces the provider chip, so one switch has one mark.
- A message with no stored level counts as the default level of its model, because the server omits defaults.
- An automatic message has no note. The next message from a person shows the switch.
