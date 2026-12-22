import { v } from "convex/values";
import { internalMutation } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { assertMessageParentAccess, authQuery } from "../functions";
import { chatHtmlRenderFields, messageFields } from "../validators";
import { latestChatMessageId, resolveChatParent } from "../_chat/chatParent";
import { chatEntityKindValidator } from "../_validators/enums";
import { LIST_LIMIT } from "../_shared/readLimits";

const renderValidator = v.object({
  _id: v.id("chatHtmlRenders"),
  _creationTime: v.number(),
  ...chatHtmlRenderFields,
});

export const create = internalMutation({
  args: {
    entityKind: chatEntityKindValidator,
    entityId: v.string(),
    title: v.string(),
    height: v.number(),
    html: v.string(),
  },
  returns: v.union(v.id("chatHtmlRenders"), v.null()),
  handler: async (ctx, args): Promise<Id<"chatHtmlRenders"> | null> => {
    const parentId = await resolveChatParent(
      ctx.db,
      args.entityKind,
      args.entityId,
    );
    if (!parentId) return null;
    const messageId = await latestChatMessageId(ctx.db, parentId);
    const bodyId = await ctx.db.insert("chatHtmlRenderBodies", {
      html: args.html,
    });
    return await ctx.db.insert("chatHtmlRenders", {
      parentId,
      ...(messageId ? { messageId } : {}),
      title: args.title,
      height: args.height,
      bodyId,
      createdAt: Date.now(),
    });
  },
});

export const listByParent = authQuery({
  args: { parentId: messageFields.parentId },
  returns: v.array(renderValidator),
  handler: async (ctx, args) => {
    await assertMessageParentAccess(ctx.db, args.parentId, ctx.userId);
    return await ctx.db
      .query("chatHtmlRenders")
      .withIndex("by_parent", (q) => q.eq("parentId", args.parentId))
      .take(LIST_LIMIT);
  },
});

export const getHtml = authQuery({
  args: { renderId: v.id("chatHtmlRenders") },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, args) => {
    const render = await ctx.db.get(args.renderId);
    if (!render) return null;
    await assertMessageParentAccess(ctx.db, render.parentId, ctx.userId);
    const body = await ctx.db.get(render.bodyId);
    return body?.html ?? null;
  },
});
