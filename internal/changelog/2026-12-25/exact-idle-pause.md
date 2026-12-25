# An idle sandbox pauses at its deadline, not at the next sweep

## Before
- A sweep every 5 minutes paused idle sandboxes, so one ran for 2.4 minutes on average after its idle time was over.

## After
- When the idle time ends before the next sweep, the sweep schedules the pause for that moment. The pause checks everything again when it runs, so new activity, an open tab or a changed setting cancels it.
- Someone who comes back just after the idle time ends meets a paused sandbox about 2 minutes sooner than before.

## Decisions
- The 5-minute sweep stays. It catches everything that is not scheduled.
- A sandbox last kept awake by someone viewing it still waits for the sweep. Only the sweep records viewing, so that time can be 5 minutes old.
- The limit of 25 pauses per sweep does not cover scheduled pauses. The most in one 5-minute window over 14 days was 9, and each now stops at its own time.
- The idle deadline has one formula, used by the pause and by the Sandbox status page.
