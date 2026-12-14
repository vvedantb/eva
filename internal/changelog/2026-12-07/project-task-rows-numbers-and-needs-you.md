# Project task rows: both numbers, and "Needs you" agrees with the line

- Each task row in a project's Tasks panel (web and phone) starts with the project task number, then the task's own number: "#12 · #640 · …".
- "Needs you" now holds a task only when `projectTaskNeedsYou` gives a reason, so the group and the row's line always agree.
- A task in review with its agent stopped and no open PR (a draft PR, a merged PR, or no PR) moved from "Needs you" to Idle. Its line says "Draft PR", "PR merged" or "With Eva". Before, it sat in "Needs you" with the wrong line "Waiting for coordinator".
- An in-review task with an open PR and its agent stopped still needs you ("Needs you: review PR #N").
