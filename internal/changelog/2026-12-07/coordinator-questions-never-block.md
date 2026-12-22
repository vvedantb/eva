# Coordinator questions never block the project chat

- A project coordinator's question no longer holds its turn open: the turn ends at once, so task wakes, task messages and new user messages keep starting turns.
- The open question is pinned above the composer on web and phone, and stays there while other work runs.
- Answering sends the question and the answer as a new user message to the coordinator, then unpins the card.
- The pinned question lives on the chat in the backend, so web and phone show the same state.
- The coordinator prompt tells it to ask with 2–3 options and keep work that does not depend on the answer moving.
- Session, quick task and child task chats keep the blocking question, which continues the same turn with the answer.
