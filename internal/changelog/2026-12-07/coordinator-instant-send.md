# Coordinator chat: send instantly, no queue

- A message a person sends to a project's coordinator while it works now shows at once as a normal sent bubble, not in the queue panel, on web and phone.
- The message reaches the agent by itself: it steers into the live turn when the model supports native steer, so nobody presses Steer.
- Messages sent close together (within 1.5 s of each other) reach the agent as one steer, in order.
- When native steer is not possible (attachments, model switch, a model without native steer), the turn is not interrupted; the messages run together as one next turn.
- A Stop no longer strands these messages: they run as the next turn.
- Messages from tasks and the system, and sessions and quick tasks, keep the plain queue.
- The rule lives in `@eva/shared/instantSend`; the server applies it in `_chat/instantSend.ts`.
