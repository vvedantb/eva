import { v } from "convex/values";
import { authMutation } from "./functions";
import { getSessionChatWithAccess } from "./_sessionChats/helpers";
import { wakeEvaOnQuietMessage } from "./_sessions/execution";

/**
 * The "Ask Eva" chip on a message Jev offered (`_replyTriage/`): wakes Eva
 * on it as if it had `@Eva`. A second tap does nothing.
 */
export const askEva = authMutation({
  args: { messageId: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const messageId = ctx.db.normalizeId("messages", args.messageId);
    const row = messageId ? await ctx.db.get(messageId) : null;
    if (!row) throw new Error("Message not found");
    const chatId = ctx.db.normalizeId("sessionChats", row.parentId);
    if (!chatId) throw new Error("Message not found");
    const context = await getSessionChatWithAccess(ctx.db, chatId, ctx.userId);
    const triage = row.replyTriage;
    if (triage?.state !== "offer") return null;
    await ctx.db.patch(row._id, {
      replyTriage: {
        ...triage,
        state: "asked",
        askedBy: ctx.userId,
        askedAt: Date.now(),
      },
    });
    await wakeEvaOnQuietMessage(ctx, { context, row, userId: ctx.userId });
    return null;
  },
});
