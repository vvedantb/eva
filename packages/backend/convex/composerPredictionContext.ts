import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { internalQuery } from "./_generated/server";
import { assertMessageParentAccess, authQuery } from "./functions";
import { chatParentIdValidator } from "./validators";
import { isTaskEvent, newestChatRows } from "./_messages/taskEvents";

const PREDICTION_CONTEXT_MESSAGE_LIMIT = 30;

function waitsOnUser(message: Doc<"messages">): boolean {
  return (
    message.role === "assistant" &&
    message.finishedAt !== undefined &&
    message.errorDetail === undefined &&
    message.pendingQuestion === undefined
  );
}

/**
 * The finished reply a composer prediction would follow, or null when there is
 * nothing to predict. Public so `textGen.predictNextMessage` checks chat access
 * as the calling user before it spends a model call.
 *
 * System rows ("Sandbox stopped") are skipped: they land after the reply in
 * most idle chats, and the user is still answering that reply.
 */
export const getPredictionTarget = authQuery({
  args: { parentId: chatParentIdValidator },
  returns: v.union(v.id("messages"), v.null()),
  handler: async (ctx, args) => {
    await assertMessageParentAccess(ctx.db, args.parentId, ctx.userId);
    const newestFirst = ctx.db
      .query("messages")
      .withIndex("by_parent", (q) => q.eq("parentId", args.parentId))
      .order("desc");
    let alerts = 0;
    for await (const message of newestFirst) {
      if (isTaskEvent(message)) continue;
      if (message.isSystemAlert !== true) {
        return waitsOnUser(message) ? message._id : null;
      }
      alerts++;
      if (alerts >= PREDICTION_CONTEXT_MESSAGE_LIMIT) break;
    }
    return null;
  },
});

export const getPredictionMessages = internalQuery({
  args: { parentId: chatParentIdValidator },
  returns: v.array(
    v.object({
      role: v.string(),
      content: v.string(),
      isSystemAlert: v.optional(v.boolean()),
    }),
  ),
  handler: async (ctx, args) => {
    const newestFirst = await newestChatRows(
      ctx.db,
      args.parentId,
      PREDICTION_CONTEXT_MESSAGE_LIMIT,
    );
    return newestFirst.reverse().map((message) => ({
      role: message.role,
      content: message.content,
      isSystemAlert: message.isSystemAlert,
    }));
  },
});
