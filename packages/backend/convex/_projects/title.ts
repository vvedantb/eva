import { v } from "convex/values";
import { internalQuery } from "../_generated/server";
import { findMainChat } from "../_sessionChats/helpers";
import { findCoordinatorSession } from "../_sessions/owner";
import { newestChatRows } from "../_messages/taskEvents";

const TITLE_CONTEXT_MESSAGE_LIMIT = 200;

export const getTitleContext = internalQuery({
  args: { projectId: v.id("projects") },
  returns: v.union(
    v.object({
      title: v.string(),
      description: v.optional(v.string()),
      repoId: v.id("githubRepos"),
      archived: v.boolean(),
      messages: v.array(
        v.object({
          role: v.string(),
          content: v.string(),
          isSystemAlert: v.optional(v.boolean()),
        }),
      ),
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    const project = await ctx.db.get(args.projectId);
    if (!project) return null;
    const session = await findCoordinatorSession(ctx.db, project._id);
    const mainChat = session ? await findMainChat(ctx.db, session._id) : null;
    const newestFirst = mainChat
      ? await newestChatRows(ctx.db, mainChat._id, TITLE_CONTEXT_MESSAGE_LIMIT)
      : [];
    return {
      title: project.title,
      description: project.description,
      repoId: project.repoId,
      archived: project.archivedAt !== undefined,
      messages: newestFirst.toReversed().map((message) => ({
        role: message.role,
        content: message.content,
        isSystemAlert: message.isSystemAlert,
      })),
    };
  },
});
