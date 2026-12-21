# Quieter PR watch

The PR watch no longer wakes a session for Linear link-back comments or Codex review summaries. When a watch update needs nothing from the person, the agent replies `[no-reply]`: the chat hides the update and the reply, and the chat is not marked unread.

Any session turn that replies exactly `[no-reply]` is saved as a silent reply, and `closeTurn` skips the unread stamp for silent replies, including project coordinator wakes.
