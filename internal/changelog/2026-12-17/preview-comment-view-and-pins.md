# Preview comments: View shows the comment on its page; pins always show

## Before

- The comment button "View in chat" opened the chat at the comment.
- Pins drew only while the comments drawer was open. In the embedded panel, `usePreviewCommentPins` got `shown: drawerShown`. In a new tab, pins came from the drawer's list, and closing the drawer cleared them. With the drawer closed, nobody saw any pin.

## After

- The button is "View" (`PREVIEW_COMMENTS_COPY.view`). It moves the preview to the comment's page, scrolls the element to the middle, rings it and pulses its pin (`Pins.reveal`, frame message `commentReveal`). On another page it waits for that page's script (`annotateReady` on web, sessionStorage in a new tab).
- The phone sheet's View opens the preview at the comment's page, as the chat menu's "Open preview" does.
- Pins show for every open comment in the chat, with the drawer open or closed. A new tab polls the list every 5 s while the drawer is closed and the tab is visible. Clicking a pin opens the drawer at its comment.
- Removed the grant's unused `view` (chat URL) claim, the comments cookie field and `linkTarget.webPath`.
- Removed the "View in chat" jump code from the previous change: `useShowChatPane`, and the phone `reachMessage` and `isReaching`.

## Follow-ups

- The phone cannot reveal one element yet: the in-app browser opens the page, and pins show there.
