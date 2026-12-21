# Preview comment page chip and lighter quotes in chat

## Before

- A preview comment in chat showed its page as a full-width `QuoteCard` box inside the bubble, path only.
- "Open in preview" was a hover tooltip; nothing showed the box was clickable.
- Reply quotes and citations were a filled card with a quote icon, a box inside the bubble.
- Pending quote chips in the composer had a border and a card fill.

## After

- `PreviewCommentPage` (web and phone) is a content-width chip above the comment text: globe, page title, then the path in muted mono.
- The chip uses a soft foreground tint; on web, hover darkens it and shows an up-right arrow.
- `previewCommentDisplay` returns `pageTitle` from the stored annotation (trimmed; `undefined` for legacy suffix-only messages, which show the path alone).
- `QuoteCard` (web and phone) is a 2px left bar with muted text, no fill and no icon; on web, hover darkens the bar and the text.
- Pending quote chips (`PendingCitationChips`, phone `QuoteChips`) use the same soft tint as the page chip, with no border.
- `QuoteCard` drops the `icon` and label props; only the old page card used them.

## Decisions

- Small radius, not a full pill, so the chips do not read as an `@Eva` mention.
- No backend change: messages already carry the full annotation, including `pageTitle`.
- Quotes show no author: `replyQuote` holds only `messageId` and `text`.
