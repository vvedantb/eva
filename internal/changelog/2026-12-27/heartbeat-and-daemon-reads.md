# Smaller live chat updates

- Busy chats keep their background agent history separate from the row a daemon polls for new work, stops and cancellations.
- Live output stores large tool results in small groups. Older groups share a subscription, so new text and steps leave finished output alone.
