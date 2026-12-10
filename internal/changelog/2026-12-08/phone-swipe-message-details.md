# Phone chat: swipe left for message time and details

- The phone no longer shows the time row under each message. A left swipe on the transcript slides every row left and shows each message's model mark and time at the right edge; on release the rows spring back.
- Covers session, quick task and coordinator chats, reply threads (which now show times) and Manager Ave. System rows slide too, so the transcript moves as one.
- One shared `SwipeDetailsRow` (one pan per row, one shared offset per transcript from `SwipeDetailsProvider`) so no surface drifts. A mostly vertical move fails the swipe and the list scrolls.
- The time text is `formatMessageMeta` in `@eva/shared/dayLabel`, used by the web footer and the phone. Web keeps its footer: a desktop has no swipe (phone-only exception).
