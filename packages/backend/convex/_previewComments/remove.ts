import { v } from "convex/values";
import type { PreviewCommentRemoval } from "@eva/shared/previewComments";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { formatMessagePreview } from "../_messages/preview";
import { reclaimQueuedAttachments } from "../_queues/attachments";
import { canTakeOutSend, takeOutSend, unsentRowsByMessage } from "../_chat/instantSend";
import { LIST_LIMIT } from "../_shared/readLimits";
import { getSessionChatWithAccess } from "../_sessionChats/helpers";

export const commentIdValidator = v.union(v.id("messages"), v.id("queuedMessages"));

export const removalValidator = v.union(
  v.literal("deleted"),
  v.literal("received"),
  v.literal("replied"),
);

function isQueuedCommentUnsent(row: Doc<"queuedMessages">): boolean {
  return row.shownAsSent !== true && row.steer === undefined;
}

export function canDeleteQueuedComment(
  row: Doc<"queuedMessages">,
  userId: Id<"users">,
): boolean {
  return row.userId === userId && isQueuedCommentUnsent(row);
}

async function turnStartedAfter(ctx: QueryCtx, row: Doc<"messages">): Promise<boolean> {
  for await (const later of ctx.db
    .query("messages")
    .withIndex("by_parent_and_role", (q) =>
      q
        .eq("parentId", row.parentId)
        .eq("role", "assistant")
        .gt("_creationTime", row._creationTime),
    )) {
    if (later.isSystemAlert !== true) return true;
  }
  return false;
}

async function postedCommentRemoval(
  ctx: QueryCtx,
  row: Doc<"messages">,
  unsentRow: Doc<"queuedMessages"> | undefined,
): Promise<PreviewCommentRemoval> {
  if (unsentRow ? !canTakeOutSend(unsentRow) : row.quiet !== true) return "received";
  if ((row.replyCount ?? 0) > 0) return "replied";
  if (unsentRow) return "deleted";
  return (await turnStartedAfter(ctx, row)) ? "received" : "deleted";
}

export async function canDeletePostedComment(
  ctx: QueryCtx,
  row: Doc<"messages">,
  userId: Id<"users">,
  unsentRow: Doc<"queuedMessages"> | undefined,
): Promise<boolean> {
  return row.userId === userId && (await postedCommentRemoval(ctx, row, unsentRow)) === "deleted";
}

async function deleteCommentMentions(
  ctx: MutationCtx,
  content: string,
  sharedMutationTime: number,
): Promise<void> {
  const message = formatMessagePreview(content);
  const sent = await Promise.all(
    [false, true].map((read) =>
      ctx.db
        .query("notifications")
        .withIndex("by_type_and_read_and_createdAt", (q) =>
          q.eq("type", "mention").eq("read", read).eq("createdAt", sharedMutationTime),
        )
        .take(LIST_LIMIT),
    ),
  );
  await Promise.all(
    sent
      .flat()
      .filter((row) => row.message === message)
      .map((row) => ctx.db.delete(row._id)),
  );
}

/**
 * Takes back the caller's own preview comment while Eva does not have it: a
 * queued one, a project comment that waits for her next turn, or a note
 * between people she has not read (she reads those when a turn starts). Otherwise nothing changes and the result says why. Its
 * mention notifications go too: they carry no comment id, but `Date.now()` is
 * frozen in a mutation, so they share the comment's timestamp. `inChat` limits a token caller to its chat.
 */
export async function removeComment(
  ctx: MutationCtx,
  params: {
    userId: Id<"users">;
    id: Id<"messages"> | Id<"queuedMessages">;
    inChat?: Id<"sessionChats">;
  },
): Promise<PreviewCommentRemoval> {
  const queuedId = ctx.db.normalizeId("queuedMessages", params.id);
  const messageId = ctx.db.normalizeId("messages", params.id);
  const queued = queuedId ? await ctx.db.get(queuedId) : null;
  const posted = messageId ? await ctx.db.get(messageId) : null;
  const row = queued ?? posted;
  if (!row) return queuedId ? "received" : "deleted";

  const chatId = ctx.db.normalizeId("sessionChats", row.parentId);
  if (
    !chatId ||
    (params.inChat !== undefined && params.inChat !== chatId) ||
    row.annotation === undefined ||
    row.replyTo !== undefined ||
    row.userId !== params.userId
  ) {
    throw new Error("Comment not found");
  }
  await getSessionChatWithAccess(ctx.db, chatId, params.userId);

  if (queued) {
    if (!isQueuedCommentUnsent(queued)) return "received";
    await deleteCommentMentions(
      ctx,
      queued.displayContent ?? queued.content,
      queued.createdAt,
    );
  } else if (posted) {
    const unsentRow = (await unsentRowsByMessage(ctx, chatId)).get(posted._id);
    const removal = await postedCommentRemoval(ctx, posted, unsentRow);
    if (removal !== "deleted") return removal;
    if (unsentRow) await takeOutSend(ctx, unsentRow, posted);
    const participants = await ctx.db
      .query("threadParticipants")
      .withIndex("by_root", (q) => q.eq("rootId", posted._id))
      .take(LIST_LIMIT);
    await Promise.all(participants.map((entry) => ctx.db.delete(entry._id)));
    await deleteCommentMentions(ctx, posted.content, posted.timestamp);
  }
  await ctx.db.delete(row._id);
  await reclaimQueuedAttachments(ctx, row);
  return "deleted";
}
