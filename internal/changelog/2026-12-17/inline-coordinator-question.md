# Coordinator question card shows inline

## Before

- A coordinator's open question (`pendingQuestions.getPinned`) sat in a fixed slot above the composer, on web and phone. The composer moved up when a question opened and down when it was answered.

## After

- The card renders in the transcript, right under the Eva reply that asked it, at the chat column width and on the same left edge as the bubble. Web: `ChatInlineQuestion`; phone: `InlineQuestion`.
- The composer has no question slot, so it stays in place.
- Answering still sends the picks as a chat message and then unpins the question; the card leaves and the sent message shows the picks.
- Shared: `findQuestionAnchorId` in `@eva/shared/pendingQuestion` picks the row.

## Decisions

- The pin stores only `askedAt`, not a message id. The anchor is the newest Eva reply created at or before `askedAt`; if a person wrote after that reply, the newest row before `askedAt`.
- Fallback: if no rendered row is that old (older page, or outside the web turn window), the card shows after the last row, so it can always be answered.
- Blocking questions and saved after-turn questions keep the composer-slot dock; only the non-blocking coordinator card moved.

## Follow-ups

- Storing the asking message id on the pin would remove the time-based guess.
