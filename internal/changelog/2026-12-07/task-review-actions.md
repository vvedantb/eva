# Review a quick task: one reviewer, Approve or Request changes

- The task header gets **Request review** for the task's maker: pick one person; the task moves to Code review and lands in that person's Inbox under Waiting on you.
- The reviewer gets **Approve** and **Request changes** (with a short note, posted as a change-request comment).
  - Request changes: back to In progress, marked "Changes requested", in the maker's Inbox.
  - Approve: with a live PR it stays in Code review, marked "Approved · waiting for merge", in the maker's Inbox until the merge moves it to Done; with no PR it is Done at once.
- **Reassign** (maker or reviewer) hands the review to someone else; **Cancel review** (maker) takes it back to In progress.
- Phone: the same actions under the task's title.
- New optional `agentTasks.review` (requested, changes requested, approved) and an index by reviewer; no migration.
