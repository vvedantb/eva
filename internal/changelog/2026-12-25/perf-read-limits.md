# CI fails when a recent speed improvement is undone

- Before: most speed fixes from 23 to 25 December had a test, but the tests for four of them (#2340, #2341, #2346, #2347) checked the answer and not how much was read. With #2340, #2346 or #2347 undone, its own tests still passed.
- After: `pnpm bench:scale` counts the rows and KiB read by chat open, chat send, composer prediction, chat hover preview, preview comments, model handoff, task table, standup badge and Inbox. It also limits what chat open and the / menu send.
- A new lint rule, `eva/no-live-picker-query`, stops a page from subscribing to the tag, mention or skill lists with `useQuery` (#2354).
- A new test checks that a page header does not fade in on the first load (#2355).
- Each limit was checked by undoing the improvement and seeing it fail.
- Not covered in CI: the chat jump fixed in #2355, reconnecting on a real phone, and the wake time of a live sandbox.
