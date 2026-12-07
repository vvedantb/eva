# Coordinator chat composer: no queue send, no Stop

- In a project's coordinator chat, the send button stays a plain Send while Eva works, because a message there goes in at once (instant send).
- The coordinator chat hides the Stop button and its keyboard shortcut, on web and phone, so a person never stops the coordinator by mistake.
- Sessions and quick tasks keep the queue send and Stop.
- Both apps key this off the same `sendsInstantly` rule in `@eva/shared/instantSend`.
