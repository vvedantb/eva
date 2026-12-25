import { v } from "convex/values";
import { internalMutation, internalQuery } from "../_generated/server";
import { findMainChat } from "../_sessionChats/helpers";
import { findCoordinatorSession } from "../_sessions/owner";
import { findPrimaryPullRequest } from "../_pullRequests/store";
import { schedulePrTitleSync } from "../_github/prTitleSync";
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

/** Applies a regenerated title only if nobody renamed the project meanwhile. */
export const applyRegeneratedTitle = internalMutation({
  args: {
    projectId: v.id("projects"),
    previousTitle: v.string(),
    title: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const project = await ctx.db.get(args.projectId);
    if (!project || project.archivedAt !== undefined) return null;
    if (project.title !== args.previousTitle) return null;
    const title = args.title.trim();
    if (title.length === 0 || title === project.title) return null;
    await ctx.db.patch(project._id, { title, updatedAt: Date.now() });
    const primaryPr = await findPrimaryPullRequest(ctx.db, {
      kind: "project",
      projectId: project._id,
    });
    if (primaryPr) {
      await schedulePrTitleSync(ctx, {
        repoId: primaryPr.repoId,
        prUrl: primaryPr.prUrl,
      });
    }
    return null;
  },
});
