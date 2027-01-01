import { v } from "convex/values";
import { internal } from "./_generated/api";
import { authMutation, authAction } from "./functions";
import { messageFields } from "./_validators/tableFields";

export const generateUploadUrl = authMutation({
  args: {},
  returns: v.string(),
  handler: async (ctx) => {
    return await ctx.storage.generateUploadUrl();
  },
});

/**
 * Attaches uploaded media to an exact message, else the turn's own reply, else
 * the latest message (legacy callbacks).
 */
export const attachMedia = authAction({
  args: {
    parentId: messageFields.parentId,
    messageId: v.optional(v.id("messages")),
    turnId: v.optional(v.string()),
    imageStorageId: v.optional(v.id("_storage")),
    videoStorageId: v.optional(v.id("_storage")),
    mediaStorageIds: v.optional(v.array(v.id("_storage"))),
    mediaNames: messageFields.mediaNames,
    mediaChapters: messageFields.mediaChapters,
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    await ctx.runMutation(internal.messages.updateLastInternal, {
      parentId: args.parentId,
      requesterUserId: ctx.userId,
      messageId: args.messageId,
      turnId: args.turnId,
      imageStorageId: args.imageStorageId,
      videoStorageId: args.videoStorageId,
      mediaStorageIds: args.mediaStorageIds,
      mediaNames: args.mediaNames,
      mediaChapters: args.mediaChapters,
    });
    return null;
  },
});
