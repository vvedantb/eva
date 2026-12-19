# Phone comments sheet threads

## Before

- The phone comments sheet showed "N replies" or Reply on each comment. Both closed the sheet and opened the chat's reply thread screen.

## After

- Each comment shows "View replies (N)", or Reply when it has no replies.
- Either one opens the comment's thread inside the sheet. The thread has Back, previous / next thread with "N of M", and the comment: initials avatar, name, time, note with mention chips, then `PreviewCommentMeta` (page and element chips and the snapshot, as under a chat bubble). The page chip opens the chat's preview at that page (`chatPreviewOpener`).
- Replies show an avatar (Eva's icon for Eva), the name, the time and the text.
- A reply box sits at the bottom of the sheet, above the keyboard. It posts with `previewComments.reply`, into the comment's chat reply thread. Replies load with `previewComments.thread`.
- Android back returns from a thread to the list. The sheet opens on the list each time.
- `StepButton` moved from the PR diff viewer to `apps/mobile/src/ui/StepButton.tsx`, so both screens share it.

## Decisions

- Uses the existing `previewComments.thread` / `reply` functions. No new backend.
- The reply box has no mention menu. A typed "@Eva" still wakes Eva, as on the web card.
- The thread copy ("Replies", "View replies (N)") is local to the phone sheet for now.

## Follow-ups

- When the web thread redesign (task #97) adds shared copy or helpers to `@eva/shared/previewComments`, use them here and drop the local copy.
- The old "N new" unread badge from `ThreadSummary` is not on the comment rows any more.
