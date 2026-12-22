# Main CI is green again

## Before

- The preview comment picker imported one reply rule from `threadPrompt.ts`. That file imports a backend type, so the picker's ES2020 type check read the whole backend and gave 61 errors.
- 10 files had comments that the "No comments" lint rule refuses.
- A reply posted in the same millisecond as "mark read" stayed unread, which failed a thread test.

## After

- The reply rule is in its own file, `shortReplyRule.ts`. The picker keeps its ES2020 check and does not read the backend.
- The refused comments are gone.
- "Mark read" always covers the newest reply.
