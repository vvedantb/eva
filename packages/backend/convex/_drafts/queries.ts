import { v } from "convex/values";
import { authQuery, hasRepoAccess } from "../functions";
import { draftTarget } from "../validators";
import { resolveTarget } from "./helpers";
import { LIST_LIMIT } from "../_shared/readLimits";
import type { Id } from "../_generated/dataModel";

/** Returns the stored draft content for a given surface target, or null if none. */
export const getForTarget = authQuery({
  args: { target: draftTarget },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, args) => {
    const { findExisting } = await resolveTarget(
      ctx.db,
      ctx.userId,
      args.target,
    );
    const draft = await findExisting();
    return draft?.content ?? null;
  },
});

/**
 * Where the current user has an unsent draft in a repo: the sessions with a
 * chat draft. Rows show a draft mark from this; it reads only the user's
 * draft index, no surface docs.
 */
export const listMarks = authQuery({
  args: { repoId: v.id("githubRepos") },
  returns: v.object({
    sessionIds: v.array(v.id("sessions")),
  }),
  handler: async (ctx, args) => {
    const empty = { sessionIds: [] };
    if (!(await hasRepoAccess(ctx.db, args.repoId, ctx.userId))) return empty;
    const rows = await ctx.db
      .query("drafts")
      .withIndex("by_user_and_repo", (q) =>
        q.eq("userId", ctx.userId).eq("repoId", args.repoId),
      )
      .take(LIST_LIMIT);
    const sessionIds = new Set<Id<"sessions">>();
    for (const row of rows) {
      if (row.kind === "sessionChat" && row.sessionId) sessionIds.add(row.sessionId);
    }
    return { sessionIds: [...sessionIds] };
  },
});
