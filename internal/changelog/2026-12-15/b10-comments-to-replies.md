# Task comments become chat replies

## Before
- Reply threads were on in project chats only.
- A task had comments beside its chat: a comment list with replies, reactions, drafts, `comment_added` and `comment_reply` notifications, and MCP tools `add_task_comment` and `list_task_comments`. The run prompt listed new comments and took the commit message from the newest one; the PR body listed every comment.
- Docs had their own comments (no rows in prod), with "Revise recap" from agent comments.

## After
- Reply threads are on in every chat: sessions, quick tasks, project tasks and projects, on web and phone. Session and quick task chats get a Replies tab (`/sessions/N/replies?thread=<root>`); project tasks get one too (`/projects/P/T/replies?thread=<root>`).
- A notification about a thread opens that thread on web (`notificationHref`) and phone (`chatTarget` + `threadRootId`).
- Task comments, reactions, emoji suggestions, comment drafts, doc comments, "Revise recap", the two MCP tools, comment-triggered runs and the comment parts of the run prompt and PR body are gone. The task's activity list keeps its creation and field changes.
- `comment_added` and `comment_reply` stay in the schema only for old rows; routing and appearance read them as `thread_reply`.

## Migration
Run once after the backend and phone deploy:

```
npx convex run dataMigrations:runCommentsToReplies --prod
```

It runs these in order (each is safe to re-run):

- `dataMigrations:commentsToReplies` (`npx convex run dataMigrations:run '{fn: "dataMigrations:commentsToReplies"}' --prod`): each live comment with an author becomes a reply under the task's prompt (the first message a person wrote in the task's chat, or the prompt posted at the task's creation time by its creator). A whole task moves at once, oldest first, so a reply to a comment is the next reply in time. The root's reply count, last reply time and repliers update; every author and the root's author join the thread. A moved comment keeps `movedToMessageId`. Authorless notes (old "PR was merged on GitHub.") and deleted comments are removed.
- `dataMigrations:retargetCommentNotifications`: a notification about a moved comment points at its thread (`threadRootId`, `chatTarget`, thread link; a `comment_*` row becomes `thread_reply`). One whose comment was removed is deleted.
- `dataMigrations:dropTaskReactions` and `dataMigrations:dropTaskCommentDrafts`.

## Decisions
- Notifications have no `messageId` field, so a moved notification points at the thread root (`threadRootId`), as every thread notification does.
- The tables `taskComments`, `taskReactions` and `docComments`, the `commentId` field and the two notification literals stay until the migration ran; B11's cleanup PR drops them and the migration.
- Rejected: keeping comments read-only beside the chat. Two places for one discussion is what this removes.

## Follow-ups
- B11 cleanup: drop the three tables, `notifications.commentId`, `drafts` task fields, `docs.pendingAgentCommentIds` and the two literals.
- Old phone builds that read or post comments break; ship the phone release with the backend.
