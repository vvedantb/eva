import type { MutationCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { ensureWorkSession } from "../_sessions/ownedSession";
import { bumpThreadRoot } from "../_messages/replies";
import { joinThread } from "../_messages/threadParticipants";
import { notificationHref } from "../notifications";
import { takeMatching } from "../_shared/takeMatching";
import { READ_PAGE_SIZE, pagedReader, readAllPages } from "../_shared/readLimits";

function isMovable(comment: Doc<"taskComments">): boolean {
  return (
    comment.authorId !== undefined &&
    comment.deletedAt === undefined &&
    comment.movedToMessageId === undefined
  );
}

async function findPromptMessage(
  ctx: MutationCtx,
  chatId: Id<"sessionChats">,
): Promise<Doc<"messages"> | null> {
  const [first] = await takeMatching(
    (cursor, numItems) =>
      pagedReader(ctx.db)
        .query("messages")
        .withIndex("by_parent_and_role", (q) =>
          q.eq("parentId", chatId).eq("role", "user"),
        )
        .paginate({ cursor, numItems }),
    (message) => message.replyTo === undefined && message.userId !== undefined,
    1,
  );
  return first ?? null;
}

async function insertPromptMessage(
  ctx: MutationCtx,
  chatId: Id<"sessionChats">,
  task: Doc<"agentTasks">,
): Promise<Doc<"messages">> {
  const rootId = await ctx.db.insert("messages", {
    parentId: chatId,
    role: "user",
    content: task.description
      ? `${task.title}\n\n${task.description}`
      : task.title,
    timestamp: task.createdAt,
    userId: task.createdBy,
  });
  const root = await ctx.db.get(rootId);
  if (!root) throw new Error("Prompt message not stored");
  return root;
}

/**
 * Moves every live, authored comment of one task into the task's chat as
 * replies under the task's prompt (the first message a person wrote there,
 * or the prompt posted as that message at the task's creation time). Oldest
 * first, so the thread reads in the original order; a reply to a comment is
 * the next reply in time. Each moved comment keeps its reply's id in
 * `movedToMessageId`, so a second pass skips it. Comments with no author
 * (old "PR was merged" notes) and deleted ones are removed; so are the
 * comments of a task that is gone.
 */
export async function moveTaskComments(
  ctx: MutationCtx,
  taskId: Id<"agentTasks">,
): Promise<void> {
  const comments = await readAllPages((cursor) =>
    pagedReader(ctx.db)
      .query("taskComments")
      .withIndex("by_task", (q) => q.eq("taskId", taskId))
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
  const task = await ctx.db.get(taskId);
  for (const comment of comments) {
    if (comment.movedToMessageId !== undefined) continue;
    if (!task || !isMovable(comment)) await ctx.db.delete(comment._id);
  }
  const movable = comments
    .filter(isMovable)
    .sort((a, b) => a.createdAt - b.createdAt);
  if (!task || movable.length === 0) return;

  const { mainChat } = await ensureWorkSession(ctx, { kind: "task", task });
  const root =
    (await findPromptMessage(ctx, mainChat._id)) ??
    (await insertPromptMessage(ctx, mainChat._id, task));
  const now = Date.now();
  const people = new Set<Id<"users">>(
    root.userId !== undefined ? [root.userId] : [],
  );
  for (const comment of movable) {
    if (comment.authorId === undefined) continue;
    const replyId = await ctx.db.insert("messages", {
      parentId: mainChat._id,
      role: "user",
      content: comment.content,
      timestamp: comment.createdAt,
      userId: comment.authorId,
      replyTo: root._id,
    });
    await bumpThreadRoot(ctx, root._id, comment.authorId, comment.createdAt);
    await ctx.db.patch(comment._id, { movedToMessageId: replyId });
    people.add(comment.authorId);
  }
  for (const userId of people) {
    await joinThread(ctx, root._id, userId, now);
  }
}

/**
 * Points a notification about a task comment at the comment's reply thread:
 * the thread root, the task's chat and the thread's link, typed as a mention
 * or a `thread_reply`. A notification whose comment was removed (or a doc
 * comment's) is deleted. One whose comment has not moved yet is left for a
 * run after `commentsToReplies`.
 */
export async function retargetCommentNotification(
  ctx: MutationCtx,
  notification: Doc<"notifications">,
): Promise<void> {
  if (notification.commentId === undefined) return;
  const commentId = ctx.db.normalizeId("taskComments", notification.commentId);
  const comment = commentId ? await ctx.db.get(commentId) : null;
  if (comment && comment.movedToMessageId === undefined) return;
  const [reply, task] = await Promise.all([
    comment?.movedToMessageId ? ctx.db.get(comment.movedToMessageId) : null,
    comment ? ctx.db.get(comment.taskId) : null,
  ]);
  const project = task?.projectId ? await ctx.db.get(task.projectId) : null;
  const repoId = task?.repoId ?? project?.repoId;
  const repo = repoId ? await ctx.db.get(repoId) : null;
  if (!task || !repo || reply?.replyTo === undefined) {
    await ctx.db.delete(notification._id);
    return;
  }
  await ctx.db.patch(notification._id, {
    type: notification.type === "mention" ? "mention" : "thread_reply",
    commentId: undefined,
    threadRootId: reply.replyTo,
    chatTarget: task._id,
    href: await notificationHref(ctx.db, repo, {
      task,
      project,
      threadRootId: reply.replyTo,
    }),
  });
}

/**
 * Deletes a task comment that `moveTaskComments` moved, so the cleanup PR
 * can drop the table. A comment not moved yet stays for `commentsToReplies`.
 */
export async function drainMovedTaskComment(
  ctx: MutationCtx,
  comment: Doc<"taskComments">,
): Promise<void> {
  if (comment.movedToMessageId !== undefined) await ctx.db.delete(comment._id);
}

/**
 * Deletes a notification that still names a comment or a comment type after
 * `retargetCommentNotification` ran, so the cleanup PR can drop `commentId`
 * and the two literals.
 */
export async function dropStaleCommentNotification(
  ctx: MutationCtx,
  notification: Doc<"notifications">,
): Promise<void> {
  if (
    notification.commentId !== undefined ||
    notification.type === "comment_added" ||
    notification.type === "comment_reply"
  ) {
    await ctx.db.delete(notification._id);
  }
}

/**
 * Deletes a draft that holds a task comment field, so the cleanup PR can
 * drop `kind: "taskComment"`, `taskId` and `parentCommentId`.
 */
export async function dropCommentDraft(
  ctx: MutationCtx,
  draft: Doc<"drafts">,
): Promise<void> {
  if (
    draft.kind === "taskComment" ||
    draft.taskId !== undefined ||
    draft.parentCommentId !== undefined
  ) {
    await ctx.db.delete(draft._id);
  }
}
