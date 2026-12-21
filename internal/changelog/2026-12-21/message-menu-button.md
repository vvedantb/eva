# Message menu on preview comments and a dots button

## Before

- Only chat messages had the right-click menu. Preview comment cards and thread posts had none.
- The menu was reachable only by right-click, Shift+F10 or a touch long press.

## After

- `ChatMessageContextMenu` renders its items once (`MessageMenuItems`) for both the right-click menu and a new `ChatMessageMenuButton` dropdown, so the two never drift.
- Chat messages show the dots button floating on the top-right corner (`menuButton="floating"`); preview comment cards and thread posts place it after the timestamp (`menuButton="inChild"`).
- Comment cards get Copy message, Copy as markdown and Reply in thread; thread posts get the two copy actions.
- The button shows on hover or focus and is hidden on coarse pointers, where a long press already opens the menu.
- Preview comments get Copy link (the chat at that message, `?message=`) and Copy thread link (the Preview tab with that thread open, `?comment=`); the thread header has a link button too.
- `previewComments.links` and `linksByToken` return the chat's absolute Eva URL (`WEB_APP_URL` + `taskHref`), so links copied in the preview proxy open Eva, not the previewed app.
- `useLinkedPreviewComment` opens the drawer on the linked thread as derived state; closing the drawer drops the param.

## Decisions

- Links come from the backend, not `window.location`: inside the preview proxy the address is the user's app.
- `copyLink` lives in `lib/utils/copyLink.ts`: importing it from `chat/messageLink.tsx` pulled nuqs into the comments bundle (+100 KiB gzip, over its 300 KiB budget).
- No hold menu on the phone comments sheet yet.
