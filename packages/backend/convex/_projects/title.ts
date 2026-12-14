import { v } from "convex/values";
import { internalMutation, internalQuery } from "../_generated/server";
import { findMainChat } from "../_sessionChats/helpers";
import { findOwnedSession } from "../_sessions/owner";
import { mirrorOwnerIntoSession } from "../_sessions/ownedSession";
import { findPrimaryPullRequest } from "../_pullRequests/store";
import { schedulePrTitleSync } from "../_github/prTitleSync";

const TITLE_CONTEXT_MESSAGE_LIMIT = 200;

/**
 * What `textGen.regenerateProjectTitle` needs to re-title a project: its
 * title, description and the recent coordinator chat in chronological order,
 * as `sessions.getTitleContext` gives a session's.
 */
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
    const session = await findOwnedSession(ctx.db, {
      kind: "project",
      projectId: project._id,
    });
    const mainChat = session ? await findMainChat(ctx.db, session._id) : null;
    const newestFirst = mainChat
      ? await ctx.db
          .query("messages")
          .withIndex("by_parent", (q) => q.eq("parentId", mainChat._id))
          .order("desc")
          .take(TITLE_CONTEXT_MESSAGE_LIMIT)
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

/**
 * Applies a regenerated project title when it is new and the project is
 * still live, then mirrors it into the coordinator session and the primary
 * PR, as `projects.update` does for a rename.
 */
export const applyRegeneratedTitle = internalMutation({
  args: { projectId: v.id("projects"), title: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const project = await ctx.db.get(args.projectId);
    if (!project || project.archivedAt !== undefined) return null;
    const title = args.title.trim();
    if (title.length === 0 || title === project.title) return null;
    await ctx.db.patch(project._id, { title, updatedAt: Date.now() });
    await mirrorOwnerIntoSession(ctx, {
      kind: "project",
      project: { ...project, title },
    });
    const primaryPr = await findPrimaryPullRequest(ctx.db, {
      kind: "project",
      projectId: project._id,
    });
    if (primaryPr) {
      await schedulePrTitleSync(ctx, {
        repoId: primaryPr.repoId,
        prUrl: primaryPr.prUrl,
        title,
      });
    }
    return null;
  },
});
