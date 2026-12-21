# Preview comment page chip in chat bubbles

## Before

- A preview comment in chat showed its page as a full-width `QuoteCard` box inside the bubble, path only.
- "Open in preview" was a hover tooltip; nothing showed the box was clickable.

## After

- `PreviewCommentPage` (web and phone) is a content-width chip above the comment text: globe, page title, then the path in muted mono.
- The chip uses a soft foreground tint; on web, hover darkens it and shows an up-right arrow.
- `previewCommentDisplay` returns `pageTitle` from the stored annotation (trimmed; `undefined` for legacy suffix-only messages, which show the path alone).
- `QuoteCard` (web) drops `icon` and `showLabel`, and the phone `QuoteCard` drops `icon` and `pressLabel`; only the page card used them.

## Decisions

- Small radius, not a full pill, so the chip does not read as an `@Eva` mention.
- No backend change: messages already carry the full annotation, including `pageTitle`.
