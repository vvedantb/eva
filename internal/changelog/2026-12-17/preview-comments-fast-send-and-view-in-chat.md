# Preview comments: instant send in a new tab, View in chat works everywhere

## Before

- In a preview opened in a new tab, the comment card stayed open for about 1.6 s after Send. It waited for html2canvas to download on first use, a full-page render and the save round trip, in that order.
- View in chat did nothing in three cases:
  - Phone-width web: the preview panel covers the chat, and the button did not switch back to it.
  - A project preview opened in a new tab: the grant named the hidden preview session's own chat, so comments went there and the chat link was empty.
  - Phone `PreviewCommentsSheet`: it scrolled only to a loaded row and did not flash it.

## After

- Comment mode preloads html2canvas, in the new tab and the embedded panel.
- In a new tab, Send closes the card at once and saves in the background. A failed save reopens the card on the same element with the note and the error. An open drawer refreshes after the save.
- `useShowChatPane()` (from `ResizablePanelLayout`) switches a phone-width layout back to the chat. The preview panel's View in chat calls it.
- `previewComments.linkTarget` maps a `projectPreview` session to the project's own session, so new-tab comments and View in chat use the project's Eva chat.
- Phone: View in chat loads older history down to the message (`useChatTranscript().reachMessage`), scrolls it to the middle and flashes it.
- Removed the unused `collapseRightSignal` prop of `ResizablePanelLayout`.

## Decisions

- A failed save reopens the card, so a typed note is never lost. If another card is open, or the element is gone, the error shows as a toolbar notice instead.

## Follow-ups

- The save is still a Node action (token check, image upload, mutation). It is hidden now, but not shorter.
