import { v } from "convex/values";
import type { DatabaseReader } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { assertMessageParentAccess, authMutation, authQuery } from "./functions";
import {
  answerQuestionIn,
  latestAnswerIn,
  latestAnswerValidator,
  questionAnswerTargetValidator,
  replyIn,
  threadChat,
  threadOf,
  threadQuestionOf,
  threadQuestionValidator,
  threadValidator,
} from "./_threads/thread";
import {
  findThreadParticipant,
  markThreadRead,
  newestReplyAt,
  threadReadState,
  threadReadStateValidator,
} from "./_messages/threadParticipants";

async function readableRoot(
  db: DatabaseReader,
  rawRootId: string,
  userId: Id<"users">,
): Promise<Doc<"messages"> | null> {
  const rootId = db.normalizeId("messages", rawRootId);
  const root = rootId ? await db.get(rootId) : null;
  if (!root || root.replyTo !== undefined) return null;
  await assertMessageParentAccess(db, root.parentId, userId);
  return root;
}

export const readState = authQuery({
  args: { rootId: v.string() },
  returns: threadReadStateValidator,
  handler: async (ctx, args) => {
    const root = await readableRoot(ctx.db, args.rootId, ctx.userId);
    return root ? await threadReadState(ctx.db, ctx.userId, root._id) : null;
  },
});

/** The thread is on screen: read up to now, and its notifications are read. */
export const markRead = authMutation({
  args: { rootId: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const root = await readableRoot(ctx.db, args.rootId, ctx.userId);
    if (root) await markThreadRead(ctx, ctx.userId, root, false);
    return null;
  },
});

/**
 * Follow or Unfollow. Unfollowing stops reply notifications; an @mention
 * still notifies. Following a thread you were not in makes you a
 * participant, read up to its newest reply.
 */
export const setFollowing = authMutation({
  args: { rootId: v.string(), following: v.boolean() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const root = await readableRoot(ctx.db, args.rootId, ctx.userId);
    if (!root) throw new Error("Message not found");
    const [row, readAt] = await Promise.all([
      findThreadParticipant(ctx.db, ctx.userId, root._id),
      newestReplyAt(ctx.db, root._id),
    ]);
    if (row) {
      if (row.following !== args.following) {
        await ctx.db.patch(row._id, { following: args.following });
      }
      return null;
    }
    await ctx.db.insert("threadParticipants", {
      rootId: root._id,
      userId: ctx.userId,
      following: args.following,
      lastReadAt: readAt,
    });
    return null;
  },
});

/** A thread's root and replies as posts, oldest first. Null when the root is gone. */
export const posts = authQuery({
  args: { rootId: v.string() },
  returns: threadValidator,
  handler: async (ctx, args) => {
    const thread = await threadChat(ctx, args.rootId, ctx.userId);
    return thread ? await threadOf(ctx, thread, ctx.userId) : null;
  },
});

/** Eva's newest reply in the thread, or null before her first. */
export const latestAnswer = authQuery({
  args: { rootId: v.string() },
  returns: latestAnswerValidator,
  handler: async (ctx, args) => {
    const root = await readableRoot(ctx.db, args.rootId, ctx.userId);
    return root ? await latestAnswerIn(ctx, root._id) : null;
  },
});

/** The open question Eva asked in the thread, or null. */
export const question = authQuery({
  args: { rootId: v.string() },
  returns: threadQuestionValidator,
  handler: async (ctx, args) => {
    const thread = await threadChat(ctx, args.rootId, ctx.userId);
    return thread ? await threadQuestionOf(ctx, thread) : null;
  },
});

/**
 * Replies in a thread on the chat's sticky model. A typed "@Eva" becomes the
 * token, so it wakes Eva. `attachments`: files from `messages.generateUploadUrl`.
 * `steer`: when Eva is answering this thread now, the reply reaches her at once
 * (`_chat/steer.ts`) instead of after she finishes.
 */
export const reply = authMutation({
  args: {
    rootId: v.string(),
    content: v.string(),
    attachments: v.optional(v.array(v.id("_storage"))),
    steer: v.optional(v.boolean()),
  },
  returns: v.id("messages"),
  handler: (ctx, args) =>
    replyIn(ctx, {
      userId: ctx.userId,
      rootId: args.rootId,
      content: args.content,
      attachmentStorageIds: args.attachments ?? [],
      steer: args.steer,
    }),
});

/** Answers the thread's open question the way `target` (from `threads.question`) says. */
export const answerQuestion = authMutation({
  args: { rootId: v.string(), target: questionAnswerTargetValidator, answer: v.string() },
  returns: v.null(),
  handler: (ctx, args) =>
    answerQuestionIn(ctx, {
      userId: ctx.userId,
      rootId: args.rootId,
      target: args.target,
      answer: args.answer,
    }),
});
