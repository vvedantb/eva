# A dead live connection is replaced when you come back to Eva

## Before
- After a network drop or a sleep, the live connection could be dead without being closed. Eva showed old data for up to a minute, and for about 4 minutes when a reconnect had hung.

## After
- When the network returns or Eva is on screen again, it asks the server for a small reply. With no reply in 3 seconds, it opens a new connection. A connection that has been slow gets longer.
- The phone app does the same when it comes to the front. This is not tested on a device.

## Decisions
- Eva asks first, because each new connection downloads every live query again.
- While a query result is still on its way, Eva waits 30 seconds. A large result on a slow link looks the same as a dead connection.
- It asks only at those moments, never on a timer.
- The question is a new public query, `connection.ping`, that reads nothing. Each ping carries the time, because Convex answers a repeated query from memory and sends nothing. `maintenance.status` could not do it: both apps subscribe to it, so the client answers it from its cache.
