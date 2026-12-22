# One thread card for chat threads and preview comments

## Before

- Preview comment cards had their own "View N replies" button; chat threads used the `ThreadSummary` pill, so the two looked different side by side in Replies.
- The chat bubble showed a preview comment as snapshot, page, text; the cards showed page, text, snapshot.

## After

- `ThreadCard` (web `lib/components/comments/ThreadCard.tsx`, phone `src/chat/ThreadCard.tsx`) is the one card for both kinds: post, then `ThreadSummary` (or Reply at 0 replies), then actions such as Resolve and View.
- `PreviewCommentContent` (one per app) fixes the order page, text, snapshot for chat bubbles, the phone thread screen and every card.
