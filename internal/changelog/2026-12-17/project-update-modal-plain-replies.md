# Project update modal: Eva's replies match the chat, events are plain lines

- The Project update modal showed Eva's reply with a timestamp and its own bubble. It now uses the chat's coordinator reply (`EvaReplyFrame`, `EvaChatReply` on web; `EvaSenderRow` and `EvaReply` on phone), with no time.
- Event lines show as centered muted system lines, not a side bubble. `projectUpdateEntries` now returns `ProjectUpdateEntry` (`event` or `reply`).
