import { v } from "convex/values";
import type { DatabaseReader, MutationCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { teamMentionRecipients } from "../_mentions/mentionRecipients";
import { syncReviewsOf } from "../_sessions/review";
import { outlastsReading } from "@eva/shared/notificationRouting";

const MAX_THREAD_PARTICIPANTS = 200;

export const MAX_UNREAD_REPLIES = 99;

export function findThreadParticipant(
  db: DatabaseReader,
  userId: Id<"users">,
  rootId: Id<"messages">,
): Promise<Doc<"threadParticipants"> | null> {
  return db
    .query("threadParticipants")
    .withIndex("by_user_and_root", (q) =>
      q.eq("userId", userId).eq("rootId", rootId),
    )
    .unique();
}

export async function joinThread(
  ctx: MutationCtx,
  rootId: Id<"messages">,
  userId: Id<"users">,
  readAt?: number,
): Promise<void> {
  const row = await findThreadParticipant(ctx.db, userId, rootId);
  if (!row) {
    await ctx.db.insert("threadParticipants", {
      rootId,
      userId,
      following: true,
      lastReadAt: readAt,
    });
    return;
  }
  if (readAt !== undefined && (row.lastReadAt ?? 0) < readAt) {
    await ctx.db.patch(row._id, { lastReadAt: readAt });
  }
}

export async function joinThreadOnReply(
  ctx: MutationCtx,
  params: {
    root: Doc<"messages">;
    reply: Doc<"messages">;
    replierId: Id<"users">;
    mentionedIds: readonly Id<"users">[];
    repoId: Id<"githubRepos">;
  },
): Promise<void> {
  const { root, replierId } = params;
  const rootMentioned = await teamMentionRecipients(
    ctx,
    root.content,
    params.repoId,
    new Set([replierId]),
  );
  const others = new Set<Id<"users">>([
    ...(root.role === "user" && root.userId !== undefined ? [root.userId] : []),
    ...rootMentioned,
    ...params.mentionedIds,
  ]);
  others.delete(replierId);
  await joinThread(ctx, root._id, replierId, params.reply._creationTime);
  await Promise.all(
    [...others].map((userId) => joinThread(ctx, root._id, userId)),
  );
}

export async function followingParticipantIds(
  db: DatabaseReader,
  rootId: Id<"messages">,
): Promise<Id<"users">[]> {
  const rows = await db
    .query("threadParticipants")
    .withIndex("by_root", (q) => q.eq("rootId", rootId))
    .take(MAX_THREAD_PARTICIPANTS);
  return rows.filter((row) => row.following).map((row) => row.userId);
}

export async function countUnreadReplies(
  db: DatabaseReader,
  row: Doc<"threadParticipants">,
): Promise<number> {
  const replies = await db
    .query("messages")
    .withIndex("by_reply_to", (q) =>
      q.eq("replyTo", row.rootId).gt("_creationTime", row.lastReadAt ?? 0),
    )
    .take(MAX_UNREAD_REPLIES + 1);
  return Math.min(
    replies.filter(
      (reply) =>
        reply.isSystemAlert !== true &&
        !(reply.role === "user" && reply.userId === row.userId),
    ).length,
    MAX_UNREAD_REPLIES,
  );
}

export const threadReadStateValidator = v.union(
  v.null(),
  v.object({
    following: v.boolean(),
    lastReadAt: v.optional(v.number()),
    unread: v.number(),
  }),
);

/** The caller's read state in a thread; null when they are not in it. */
export async function threadReadState(
  db: DatabaseReader,
  userId: Id<"users">,
  rootId: Id<"messages">,
) {
  const row = await findThreadParticipant(db, userId, rootId);
  if (!row) return null;
  return {
    following: row.following,
    lastReadAt: row.lastReadAt,
    unread: row.following ? await countUnreadReplies(db, row) : 0,
  };
}

export async function newestReplyAt(
  db: DatabaseReader,
  rootId: Id<"messages">,
): Promise<number | undefined> {
  const newest = await db
    .query("messages")
    .withIndex("by_reply_to", (q) => q.eq("replyTo", rootId))
    .order("desc")
    .first();
  return newest?._creationTime;
}

/**
 * Read up to now, or to the newest reply when its creation time is a fraction
 * of a millisecond later: thread replies and Eva's answers posted in the main chat
 * (a preview comment's) both count. The root's author joins on first read,
 * so their own comment tracks what Eva said since.
 */
export async function markThreadRead(
  ctx: MutationCtx,
  userId: Id<"users">,
  root: Doc<"messages">,
  answered: boolean,
): Promise<void> {
  const [row, newestReply, unread] = await Promise.all([
    findThreadParticipant(ctx.db, userId, root._id),
    newestReplyAt(ctx.db, root._id),
    ctx.db
      .query("notifications")
      .withIndex("by_user_and_thread_root_and_read", (q) =>
        q.eq("userId", userId).eq("threadRootId", root._id).eq("read", false),
      )
      .take(MAX_THREAD_PARTICIPANTS),
  ]);
  const readAt = Math.max(Date.now(), newestReply ?? 0);
  if (row) {
    if ((row.lastReadAt ?? 0) < readAt) {
      await ctx.db.patch(row._id, { lastReadAt: readAt });
    }
  } else if (root.role === "user" && root.userId === userId) {
    await joinThread(ctx, root._id, userId, readAt);
  }
  const settled = unread.filter((notification) => answered || !outlastsReading(notification));
  await Promise.all(
    settled.map((notification) => ctx.db.patch(notification._id, { read: true })),
  );
  await syncReviewsOf(ctx, settled);
}
