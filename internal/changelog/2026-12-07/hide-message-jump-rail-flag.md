# Hide message jump rail flag

- New experimental flag `hideChatJumpRail` (Settings → Experimental → Appearance, off by default) hides the message jump rail in every web chat.
- `ChatBody` reads experimental flags once and combines the flag with the `hideJumpRail` prop, so sessions, quick tasks, projects, workflow modules and Ave share one rule.
- When the rail is hidden, `ChatBody` skips the `listUserMessagesByParent` subscription, because only the rail uses it.
- The phone has no jump rail; the flag shows in its Experimental list from `@eva/shared` and has no effect there.
