# Board: To do, In progress, In review, Done, with review by @mention

## Before
- Work had seven stored statuses. Business Review, Code Review and Cancelled needed a person to move the card, so they drifted from what was really happening.
- Outside projects, a merged PR moved a card to Done while people still worked in the chat.

## After
- `sessions.workStatus` is `draft`, `todo`, `in_progress` or `done`. The Board shows To Do, In Progress, In Review and Done on web and phone.
- In Review is never stored as a status. `sessions.review` lists who was asked, by whom and since when (`_sessions/review.ts`), and `boardColumn` in `@eva/shared/taskMeta` turns it into the column.
- A mention that asks for something opens an ask. It ends when the person posts there, presses Done in their Inbox, the author takes it back, or the work is marked Done.
- In Review is grouped by the person waited on. Your own group comes first, as "Waiting on you". Work that waits on two people shows once, under the person asked first.
- A merge moves only project work to Done. Other cards show a Merged or Closed badge and wait for Mark as Done. Marking work Done never closes a PR.
- A failed run outside a project stays In Progress and is marked as failed.
- The Inbox has two groups: Needs you, and New since you looked.
- "Send for Review" is now "Mark PR ready", because review is a mention.
- Ship rate is Done work with a merged PR, divided by all Done work.
- `b2Statuses` leaves a line in the chat of each session it changes, such as "Session moved from Code Review (legacy) → In Progress". It notifies nobody.

## Decisions
- `review` is kept on the session so the Board can page and count by index, and one function (`syncSessionReview`) writes it.
- Jev has a fourth mention route, `withdraw`, so "@Priya never mind" closes the ask. If Jev cannot answer, the mention counts as an ask.
- Readers map the old stored statuses until the migration runs, so no card leaves the Board between the deploy and the migration.
- No reviewer picker: a mention already says who and why.

## Follow-ups
- Run `npx convex run dataMigrations:b2Statuses --prod` after the deploy. It is safe to run again.
- Then merge the narrow PR, which drops the old values from the schema.
- Old phone builds send removed arguments, so publish a phone release with this deploy.
- A status change no longer opens, closes or drafts a PR, so the code that queued those changes (`prLifecycleActions`, `prLifecycleRun`) is gone. "Mark PR ready" uses `markPrReady`.
