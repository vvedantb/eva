import { boardAction } from "@eva/shared/boardAction";
import { patchTaskState } from "../_agentTasks/closeTimes";
import { ConvexError, v } from "convex/values";
import { LIST_LIMIT } from "../_shared/readLimits";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import {
  authMutation,
  authQuery,
  getSessionWithAccess,
  getTeamMembership,
} from "../functions";

/** The viewer as `boardAction` reads them: a team's owner and an Eva admin manage the Board of its apps. */
export async function boardViewer(
  db: QueryCtx["db"],
  repoId: Id<"githubRepos">,
  userId: Id<"users">,
): Promise<{ id: Id<"users">; managesBoard: boolean }> {
  const [user, repo] = await Promise.all([db.get(userId), db.get(repoId)]);
  const membership = repo?.teamId ? await getTeamMembership(db, repo.teamId, userId) : null;
  return { id: userId, managesBoard: user?.isAdmin === true || membership?.role === "owner" };
}

/** The apps whose Board the viewer manages (`boardViewer`). */
export const listManagedBoardRepoIds = authQuery({
  args: {},
  returns: v.array(v.id("githubRepos")),
  handler: async (ctx) => {
    const [user, memberships] = await Promise.all([
      ctx.db.get(ctx.userId),
      ctx.db
        .query("teamMembers")
        .withIndex("by_user", (q) => q.eq("userId", ctx.userId))
        .take(LIST_LIMIT),
    ]);
    const managed = memberships.filter(
      (membership) => user?.isAdmin === true || membership.role === "owner",
    );
    const repos = await Promise.all(
      managed.map(({ teamId }) =>
        ctx.db
          .query("githubRepos")
          .withIndex("by_team", (q) => q.eq("teamId", teamId))
          .take(LIST_LIMIT),
      ),
    );
    return repos.flat().map((repo) => repo._id);
  },
});

/** A mentioned teammate puts a personal session, or its project, on the team's Board. */
export async function shareWork(
  ctx: MutationCtx,
  session: Doc<"sessions"> | null,
  project: Doc<"projects"> | null,
): Promise<void> {
  if (session?.personal) await patchTaskState(ctx, session._id, { personal: undefined });
  if (project?.personal) await ctx.db.patch(project._id, { personal: undefined });
}

/** Puts a session on the Board or takes it off (`boardAction` says who may). */
export const setOnBoard = authMutation({
  args: { id: v.id("sessions"), onBoard: v.boolean() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const session = await getSessionWithAccess(ctx.db, args.id, ctx.userId);
    const action = boardAction(session, await boardViewer(ctx.db, session.repoId, ctx.userId));
    if (action === null) {
      throw new ConvexError("Only the person who started the session, or a team owner, can change this.");
    }
    if (action === (args.onBoard ? "add" : "remove")) {
      await patchTaskState(ctx, session, { personal: args.onBoard ? undefined : true });
    }
    return null;
  },
});
