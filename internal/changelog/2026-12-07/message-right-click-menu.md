# Message actions in the right-click menu

- Chat messages have no hover toolbar or hover action row on any chat surface (sessions, quick tasks, projects, coordinator and Ave chats). All their actions are in the right-click menu.
- The menu order: Good reply and Bad reply first on a finished reply (the chosen one is filled), then Reply in thread, Copy message, Copy as markdown, Copy link, Fork from here, Diff this turn and Restore, then a last line with the model, the time and how long the reply took.
- A thumb saves the rating at once and opens the comment box where the menu was.
- A message can take keyboard focus; the context-menu key or Shift+F10 opens its menu.
- The order and labels live in `@eva/shared/messageMenu` (`MESSAGE_MENU_ACTIONS`, `MESSAGE_RATINGS`), so the phone press-and-hold menu shows the same thumbs and actions in the same order.
- Removed `MessageToolbar`, `ChatMessageActions` and `TurnFeedbackActions`; `ThumbsRating` now shares its comment box (`useRatingDraft`, `RatingCommentPopover`) with the menu.
