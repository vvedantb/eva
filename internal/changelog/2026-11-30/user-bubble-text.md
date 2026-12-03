# User message text is readable again

- The package colours a user bubble's text with `group-[.is-user]:text-primary-foreground` (white), which beat eva's plain `text-foreground`, so light-theme user messages were white on light grey. `ChatMessage` and `SubagentThreadView` now also set `group-[.is-user]:text-foreground`, as they already did for the background
