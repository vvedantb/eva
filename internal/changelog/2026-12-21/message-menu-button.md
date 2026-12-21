# Message menu on preview comments and a dots button

## Before

- Only chat messages had the right-click menu. Preview comment cards and thread posts had none.
- The menu was reachable only by right-click, Shift+F10 or a touch long press.

## After

- `ChatMessageContextMenu` renders its items once (`MessageMenuItems`) for both the right-click menu and a new `ChatMessageMenuButton` dropdown, so the two never drift.
- Chat messages show the dots button floating on the top-right corner (`menuButton="floating"`); preview comment cards and thread posts place it after the timestamp (`menuButton="inChild"`).
- Comment cards get Copy message, Copy as markdown and Reply in thread; thread posts get the two copy actions.
- The button shows on hover or focus and is hidden on coarse pointers, where a long press already opens the menu.

## Decisions

- No Copy link on preview comments: the chat link uses the current address, which is the preview page inside the embed.
- No hold menu on the phone comments sheet yet.
