import { v } from "convex/values";
import type { Id } from "../_generated/dataModel";
import { internalQuery } from "../_generated/server";
import { hasSessionAccess, hasSessionChatAccess, scopedListQuery } from "../functions";
import { withChatAgents } from "../_sessions/backgroundAgents";
import { sessionValidator } from "../_sessions/helpers";
import {
  findMainChat,
  loadSessionChat,
  sessionChatValidator,
} from "./helpers";

export const get = scopedListQuery({
  args: { chatId: v.id("sessionChats") },
  returns: v.union(sessionChatValidator, v.null()),
  handler: async (ctx, args) => {
    const chat = await ctx.db.get(args.chatId);
    if (!chat) return null;
    if (!(await hasSessionChatAccess(ctx.db, chat, ctx.userId, ctx.canAccessRepo))) return null;
    return withChatAgents(ctx.db, chat);
  },
});

/**
 * A session's one chat (Main). Null when the session has no Main chat yet:
 * the page then calls `ensureMain` and this query re-fires.
 */
export const resolveForSession = scopedListQuery({
  args: { sessionId: v.id("sessions") },
  returns: v.union(sessionChatValidator, v.null()),
  handler: async (ctx, args) => {
    const chat = await findMainChat(ctx.db, args.sessionId);
    if (!chat) return null;
    if (ctx.person) {
      if (!(await hasSessionChatAccess(ctx.db, chat, ctx.userId, ctx.canAccessRepo))) return null;
    } else {
      const session = await ctx.db.get(args.sessionId);
      if (!session || !(await hasSessionAccess(ctx.db, session, ctx.userId))) return null;
    }
    return withChatAgents(ctx.db, chat);
  },
});

export const getInternal = internalQuery({
  args: { chatId: v.string() },
  returns: v.union(
    v.object({ chat: sessionChatValidator, session: sessionValidator }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    const chatId = ctx.db.normalizeId("sessionChats", args.chatId);
    if (!chatId) return null;
    const context = await loadSessionChat(ctx.db, chatId);
    return context && { ...context, chat: await withChatAgents(ctx.db, context.chat) };
  },
});

const deliveryChatValidator = v.object({
  chatId: v.id("sessionChats"),
  lastModel: v.optional(v.string()),
});

export const resolveDeliveryChat = scopedListQuery({
  args: { sessionId: v.id("sessions") },
  returns: v.union(deliveryChatValidator, v.null()),
  handler: async (ctx, args) => {
    const session = await ctx.db.get(args.sessionId);
    if (!session) return null;
    if (!(await hasSessionAccess(ctx.db, session, ctx.userId, ctx.canAccessRepo))) return null;
    const chat = await findMainChat(ctx.db, args.sessionId);
    if (!chat) return null;
    return { chatId: chat._id, lastModel: chat.lastModel };
  },
});

export type DeliveryChat = {
  chatId: Id<"sessionChats">;
  lastModel?: string;
};
