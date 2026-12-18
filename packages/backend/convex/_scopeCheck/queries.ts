import { v } from "convex/values";
import { internalQuery } from "../_generated/server";
import type { QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { resolveExperimentalFlags } from "../_auth/experimentalFlags";
import { messageMediaStorageIds } from "../_messages/media";
import { isScreenshotType, MAX_SCREENSHOTS } from "./visual";
import { newestChatRows } from "../_messages/taskEvents";

const RECENT_MESSAGE_LIMIT = 60;

async function resolveRepoId(
  ctx: QueryCtx,
  parentId: Doc<"messages">["parentId"],
): Promise<Id<"githubRepos"> | null> {
  const chatId = ctx.db.normalizeId("sessionChats", parentId);
  if (chatId !== null) {
    return (await ctx.db.get(chatId))?.repoId ?? null;
  }
  const sessionId = ctx.db.normalizeId("sessions", parentId);
  if (sessionId !== null) {
    return (await ctx.db.get(sessionId))?.repoId ?? null;
  }
  const projectId = ctx.db.normalizeId("projects", parentId);
  if (projectId !== null) {
    return (await ctx.db.get(projectId))?.repoId ?? null;
  }
  const taskId = ctx.db.normalizeId("agentTasks", parentId);
  if (taskId !== null) {
    return (await ctx.db.get(taskId))?.repoId ?? null;
  }
  return null;
}

export const getTurnContext = internalQuery({
  args: { messageId: v.id("messages") },
  returns: v.union(
    v.null(),
    v.object({
      repoId: v.id("githubRepos"),
      beforeSha: v.string(),
      afterSha: v.string(),
      prompt: v.string(),
      reply: v.string(),
    }),
  ),
  handler: async (ctx, args) => {
    const message = await ctx.db.get(args.messageId);
    if (!message || message.role !== "assistant") return null;
    if (message.scopeCheck !== undefined) return null;

    const { beforeSha, afterSha } = message;
    if (beforeSha === undefined || afterSha === undefined) return null;
    if (beforeSha === afterSha) return null;

    const repoId = await resolveRepoId(ctx, message.parentId);
    if (repoId === null) return null;

    const recent = await newestChatRows(
      ctx.db,
      message.parentId,
      RECENT_MESSAGE_LIMIT,
    );
    const index = recent.findIndex((row) => row._id === message._id);
    if (index < 0) return null;
    const prompt = recent
      .slice(index + 1)
      .find((row) => row.role === "user" && row.isSystemAlert !== true);
    if (!prompt) return null;
    const asker =
      prompt.userId === undefined ? null : await ctx.db.get(prompt.userId);
    if (!resolveExperimentalFlags(asker).scopeCheck) return null;

    return {
      repoId,
      beforeSha,
      afterSha,
      prompt: prompt.content,
      reply: message.content,
    };
  },
});

export const getTurnScreenshots = internalQuery({
  args: { messageId: v.id("messages") },
  returns: v.array(v.id("_storage")),
  handler: async (ctx, args) => {
    const message = await ctx.db.get(args.messageId);
    if (!message) return [];
    const screenshots: Id<"_storage">[] = [];
    for (const storageId of messageMediaStorageIds(message)) {
      const meta = await ctx.db.system.get("_storage", storageId);
      if (isScreenshotType(meta?.contentType)) screenshots.push(storageId);
    }
    return screenshots.slice(-MAX_SCREENSHOTS);
  },
});
