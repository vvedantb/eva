# Chat: model after Eva's name

- Eva's name label (`TeammateName` via `EvaTeammateTurn` and `EvaReplyFrame`) now ends with " · " and the turn's model and reasoning, e.g. "Eva · 12:29 AM · Claude Opus · Medium". Hovering the model shows the account it ran on ("Account: Team").
- `turnSenderModel` in `ChatMessage.tsx` builds the model text once for the label and the right-click menu's meta line.
- Web only; the phone has no hover, so it is unchanged.
