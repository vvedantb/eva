# A chat whose queue waits for a person lets its sandbox sleep

## Before
- A message left in the queue after Stop, or behind an unanswered question, counted as work about to run. The sandbox never paused and ran until Vercel's 24 h limit.
- The "Sandbox paused" line closed an open question: the card left the chat, and the next queue check could wake the sandbox and run the queued message with the question unanswered.

## After
- The idle pause and the leak sweep ask the queue itself which message runs next. When none can, the sandbox pauses and stays closed until someone presses Steer, answers or sends a message.
- Sandbox lines and other system alerts no longer close a question. Its card stays in the web and phone apps until a person writes.

## Decisions
- One rule, `nextRunnableQueuedMessage`, serves the queue and the pause check, so the two cannot disagree.
- The usage-limit check looks at the message that runs next, not at the first one in the queue.
