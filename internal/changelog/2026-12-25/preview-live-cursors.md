# Direct-link previews show who is online and their cursors

## Before
- Eva's own pages showed teammates' live cursors. A preview opened in a new tab showed nobody.

## After
- The preview toolbar shows an avatar for each other person with this chat's preview open in a new tab, on any page.
- People on the same page see each other's cursors, hover outlines and clicks, as in Eva.

## How
- `previewPresence.ts` holds the token versions of the `presence` functions. The room comes from the token's chat, so a previewed page cannot reach other rooms.
- The page script reports itself every 10 seconds (`/preview-comments/viewers`). It loads the comments UI bundle for cursors only when someone else is there.
- `RemoteCursors` draws the cursors in both places. The server now sends the cursor colour as hex, so the bundle needs no colour table.
- `TokenConvexClient` keeps presence mutations apart, so a mouse move does not refetch the comments.

## Decisions
- New-tab viewers only. Eva's Preview tab has no token in its page; showing those people needs a relay into the iframe.
- `useLiveCursors` checks the payload with a plain guard. Zod added 14 to 102 KiB gzip to the bundle.
- The bundle budget went from 315 to 320 KiB gzip. The bundle is now 318 KiB.
- An expired link returns empty presence, not an error, because the presence hook would raise it in the previewed app.

## Limits
- Someone who closes the tab stays in the toolbar for up to about 35 seconds.
- The link's token lasts an hour. Presence then stops until the preview is reopened, as comments do.
