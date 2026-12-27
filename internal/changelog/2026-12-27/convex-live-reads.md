# Smaller Convex reads for live work and chat

## Before

- Inbox and session lists watched full turns, including prompts and lease renewals.
- Finding the latest task run scanned every later chat reply.
- New chat messages could reload the opening history on web and mobile.

## After

- Turn creation and closing maintain small activity rows. Existing open turns remain visible until they close.
- Indexes narrow task runs, pending questions, active sessions and automations. Idle heartbeats can renew a lease without sending the same activity again.
- Chat follows two adjacent live ranges. Edits to earlier messages still appear.

## Verification

- The last-run regression test reads within 2 KiB after 1,000 unrelated replies with 2 KiB prompts.
