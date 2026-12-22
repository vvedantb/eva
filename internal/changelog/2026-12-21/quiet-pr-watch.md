# Quieter PR watch

Jev now decides whether a bot comment on a watched PR wakes the agent. Link-backs, review summaries and reviews that find nothing new to fix no longer start a turn. A person's comment always wakes the agent, and so does every comment when Jev cannot answer.

When a watch update still needs nothing from the person, the agent replies `[no-reply]`: the chat hides the update and the reply, and the chat is not marked unread.

Any session turn that replies exactly `[no-reply]` is saved as a silent reply, and `closeTurn` skips the unread stamp for silent replies, including project coordinator wakes.
