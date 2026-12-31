# Messaging-style chat

## Before

- A session or quick task chat showed every agent step while Eva worked. A finished turn hid the notes that the agent wrote between steps.
- A message sent during a turn waited in the queue until someone steered it.

## After

- The experimental flag `messagingChat` ("Messaging-style chat", off by default) changes both, on web and mobile.
- The agent's notes show as messages, with three dots until the turn ends. After 20 seconds without new text, the current step shows beside the dots. Steps open from "Worked for".
- A message sent during a turn shows as sent at once. Claude and Codex read it during the turn. Other models, and messages with files, run next and show "Waiting". Stop stays.

## Decisions

- Notes come from the text the agent already writes, not from a new tool: a model can forget to call a tool.
- Folded transcripts keep notes and steers, so notes stay after a turn ends. Turns folded before this change show no notes until opened.
- A steer step marks where the agent read a message, so each note stays above or below that message (`placeTurnNotes`).
- At a usage limit, messages still queue, because the queue is where a person moves them to another account.
- Project and Manager Ave chats do not change.
