import { v, type Infer } from "convex/values";
import { isAutomaticSend } from "@eva/shared";
import { assertMayInstruct } from "./_auth/computerControl";
import { isPersonCalling } from "./_auth/sandboxIdentity";
import { reclaimQueuedAttachments } from "./_queues/attachments";
import { authMutation, authQuery, hasChatParentAccess } from "./functions";
import { aiModelValidator, queuedMessageFields } from "./validators";
import { drainChatQueueQuietly } from "./_queues/helpers";
import { steerQueuedMessage } from "./_chat/steer";
import { findMainChat } from "./_sessionChats/helpers";
import type { DatabaseReader } from "./_generated/server";
import {
  LIST_LIMIT,
  READ_PAGE_SIZE,
  pagedReader,
  readAllPages,
} from "./_shared/readLimits";

const parentIdValidator = queuedMessageFields.parentId;
type QueueParentId = Infer<typeof parentIdValidator>;

async function resolveQueueParent(
  db: DatabaseReader,
  parentId: QueueParentId,
): Promise<QueueParentId> {
  const sessionId = db.normalizeId("sessions", parentId);
  if (!sessionId) return parentId;
  return (await findMainChat(db, sessionId))?._id ?? parentId;
}

const queuedMessageValidator = v.object({
  _id: v.id("queuedMessages"),
  _creationTime: v.number(),
  ...queuedMessageFields,
});

/**
 * Lists queued messages for a parent entity, ordered by run order. Queued
 * thread replies are left out: they answer in their thread, not the chat.
 * Instant sends are left out too: they already show as sent bubbles.
 * Automatic sends of any kind (wake prompts, PR-watch updates, routines, task
 * and agent messages) are left out (`isAutomaticSend`): no person wrote them.
 */
export const listByParent = authQuery({
  args: { parentId: parentIdValidator },
  returns: v.array(queuedMessageValidator),
  handler: async (ctx, args) => {
    const parentId = await resolveQueueParent(ctx.db, args.parentId);
    const parent = await ctx.db.get(parentId);
    if (!parent || !parent.repoId) {
      return [];
    }
    if (!(await hasChatParentAccess(ctx.db, parent, ctx.userId))) {
      return [];
    }
    const rows = await ctx.db
      .query("queuedMessages")
      .withIndex("by_parent_and_reply_to_and_order", (q) =>
        q.eq("parentId", parentId).eq("replyTo", undefined),
      )
      .order("asc")
      .take(LIST_LIMIT);
    return rows.filter(
      (row) => row.shownAsSent !== true && !isAutomaticSend(row),
    );
  },
});

/**
 * The sent bubbles the agent gets only with its next turn: their row is not on
 * its way into the live turn. Messaging-style chat marks these "Waiting".
 */
export const listWaitingSends = authQuery({
  args: { parentId: parentIdValidator },
  returns: v.array(v.id("messages")),
  handler: async (ctx, args) => {
    const parentId = await resolveQueueParent(ctx.db, args.parentId);
    const parent = await ctx.db.get(parentId);
    if (!parent || !(await hasChatParentAccess(ctx.db, parent, ctx.userId))) {
      return [];
    }
    const rows = await ctx.db
      .query("queuedMessages")
      .withIndex("by_parent_and_reply_to_and_order", (q) =>
        q.eq("parentId", parentId).eq("replyTo", undefined),
      )
      .take(LIST_LIMIT);
    return rows
      .filter((row) => row.shownAsSent === true && row.steer === undefined)
      .flatMap((row) => row.sentMessageIds ?? []);
  },
});

export const update = authMutation({
  args: {
    id: v.id("queuedMessages"),
    content: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const queuedMessage = await ctx.db.get(args.id);
    if (!queuedMessage) {
      throw new Error("Queued message not found");
    }
    const parent = await ctx.db.get(queuedMessage.parentId);
    if (!parent || !parent.repoId) {
      throw new Error("Queued message parent not found");
    }
    if (!(await hasChatParentAccess(ctx.db, parent, ctx.userId))) {
      throw new Error("Not authorized");
    }
    await assertMayInstruct(ctx, parent);

    const content = args.content.trim();
    if (!content) {
      throw new Error("Queued message cannot be empty");
    }

    await ctx.db.patch(args.id, {
      content,
      displayContent: undefined,
      annotation: undefined,
      fromPerson: queuedMessage.userId === ctx.userId && (await isPersonCalling(ctx)),
    });
    await ctx.db.patch(queuedMessage.parentId, { updatedAt: Date.now() });
    return null;
  },
});

/**
 * Sends a queued message now and redirects the running agent with it. Claude
 * and Codex take it into the live turn; every other provider stops the turn
 * and runs it next. An idle chat just sends it. See `_chat/steer.ts`.
 */
export const steer = authMutation({
  args: {
    id: v.id("queuedMessages"),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const queuedMessage = await ctx.db.get(args.id);
    if (!queuedMessage) {
      return null;
    }
    const parent = await ctx.db.get(queuedMessage.parentId);
    if (!parent || !parent.repoId) {
      return null;
    }
    if (!(await hasChatParentAccess(ctx.db, parent, ctx.userId))) {
      throw new Error("Not authorized");
    }
    await steerQueuedMessage(ctx, queuedMessage);
    return null;
  },
});

/**
 * Deletes a queued message, its attached blobs, and updates the parent's
 * timestamp. The blobs are safe to delete because a queued message's
 * attachments are uploaded for that message alone, and dequeuing hands the same
 * ids to the `messages` row without going through here (see `_queues/helpers`).
 * Returns false when the message already left the queue.
 */
export const remove = authMutation({
  args: {
    id: v.id("queuedMessages"),
  },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const queuedMessage = await ctx.db.get(args.id);
    if (!queuedMessage) {
      return false;
    }
    const parent = await ctx.db.get(queuedMessage.parentId);
    if (!parent || !parent.repoId) {
      return false;
    }
    if (!(await hasChatParentAccess(ctx.db, parent, ctx.userId))) {
      throw new Error("Not authorized");
    }

    await ctx.db.delete(args.id);
    await reclaimQueuedAttachments(ctx, queuedMessage);
    await ctx.db.patch(queuedMessage.parentId, { updatedAt: Date.now() });
    return true;
  },
});

/**
 * Moves every queued message onto another model and account, then sends the
 * next one if nothing else holds the queue. The composer calls this when the
 * user switches provider or account while the queue waits out a usage limit:
 * the new credential has no reason to wait, so the queue goes now. The account
 * is the sender's raw pick, re-resolved against the owner's accounts at dequeue
 * like any queued message.
 */
export const switchCredential = authMutation({
  args: {
    parentId: parentIdValidator,
    model: aiModelValidator,
    providerAccountId: v.optional(v.id("userProviderAccounts")),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const parentId = await resolveQueueParent(ctx.db, args.parentId);
    const parent = await ctx.db.get(parentId);
    if (!parent || !parent.repoId) {
      throw new Error("Queued message parent not found");
    }
    if (!(await hasChatParentAccess(ctx.db, parent, ctx.userId))) {
      throw new Error("Not authorized");
    }

    const queued = await readAllPages((cursor) =>
      pagedReader(ctx.db)
        .query("queuedMessages")
        .withIndex("by_parent_and_order", (q) => q.eq("parentId", parentId))
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    );
    for (const message of queued) {
      await ctx.db.patch(message._id, {
        model: args.model,
        providerAccountId: args.providerAccountId,
      });
    }
    await drainChatQueueQuietly(ctx, parentId);
    return null;
  },
});

/**
 * Rewrites the run order of a parent's queued messages. `orderedIds` is the
 * desired top-to-bottom order; each message's `order` is set to its 0-based
 * position. A later enqueue uses Date.now() (far larger), so newly queued
 * messages always land after a reordered set.
 */
export const reorder = authMutation({
  args: {
    parentId: parentIdValidator,
    orderedIds: v.array(v.id("queuedMessages")),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const parentId = await resolveQueueParent(ctx.db, args.parentId);
    const parent = await ctx.db.get(parentId);
    if (!parent || !parent.repoId) {
      throw new Error("Queued message parent not found");
    }
    if (!(await hasChatParentAccess(ctx.db, parent, ctx.userId))) {
      throw new Error("Not authorized");
    }

    let index = 0;
    for (const id of args.orderedIds) {
      const queuedMessage = await ctx.db.get(id);
      if (!queuedMessage) continue;
      if (queuedMessage.parentId !== parentId) {
        throw new Error("Queued message does not belong to this parent");
      }
      await ctx.db.patch(id, { order: index });
      index += 1;
    }
    await ctx.db.patch(parentId, { updatedAt: Date.now() });
    return null;
  },
});
