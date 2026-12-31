# Chats show when the context was compacted

## Before

- "Context compacted" sat inside the folded step list, with no sizes.

## After

- Each finished reply that compacted shows a line such as "Context compacted 200k → 14k". Web and phone.

## Decisions

- Read from the reply's own step log; rejected a separate system message, which would need its own ordering.
- Claude only: the other providers do not report both sizes to Eva today.
