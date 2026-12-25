# A chat stopped with messages in its queue lets its sandbox sleep

## Before
- Stop holds the messages already in the queue until someone presses Steer. The idle pause still counted them as work about to run, so the sandbox never paused and ran until Vercel's 24 h limit.

## After
- The idle pause and the leak sweep skip messages held by Stop. The sandbox pauses and stays closed until someone presses Steer or sends a message.

## Decisions
- One rule, `nextRunnableQueuedMessage`, serves the queue and the pause check, so the two cannot disagree about a Stop.
- The usage-limit check looks at the message that runs next, not at the first one in the queue.
- A queue behind an unanswered question still keeps the sandbox awake. The "Sandbox paused" line would close the question, and the queue would then wake the sandbox.
