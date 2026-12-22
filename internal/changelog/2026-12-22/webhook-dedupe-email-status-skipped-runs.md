# GitHub redeliveries, automation email status and skipped scheduled runs

## Before
- GitHub sends a redelivered webhook with the same id, and Eva ran every handler again.
- An automation email showed "sent" before the send started, so a failed send looked delivered.
- A scheduled run that could not start was dropped with no message.

## After
- Eva claims each `X-GitHub-Delivery` id once and answers "Already handled" to a repeat.
- An automation email is `sending` until its delivery reports `sent` or `failed`, and it keeps the list of people not reached.
- A skipped scheduled run notifies the person who created it, or wakes the project coordinator, with the reason.

## Decisions
- A failed webhook gives up its claim, so GitHub can redeliver it.
- Claims stay 7 days, then an hourly job deletes them.
- A delivery that never reports becomes `failed` after 15 minutes, because a Convex action can run for 10 at most.
- A skipped run is not retried: the work already moved on, so a person or the coordinator decides.

## Follow-ups
- A failed email has no "send again" button yet.
