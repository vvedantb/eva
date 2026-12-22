import { v } from "convex/values";
import type { Id } from "../_generated/dataModel";
import {
  authQuery,
  hasRepoAccess,
  hasTaskAccess,
  isTaskVisibleTo,
} from "../functions";
import { deploymentStatusValidator } from "../validators";
import { loadWorkSession } from "../_sessions/record";
import { taskHasRun } from "./runSummary";
import { hasActiveTaskRun, taskRunFailure } from "./taskRunStatus";

export const getRunFacts = authQuery({
  args: { sessionId: v.id("sessions") },
  returns: v.union(
    v.object({
      hasRuns: v.boolean(),
      hasActiveRun: v.boolean(),
      deploymentStatus: v.optional(deploymentStatusValidator),
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    const session = await loadWorkSession(ctx.db, args.sessionId);
    if (!session || !(await hasTaskAccess(ctx.db, session, ctx.userId))) return null;
    const [hasRuns, hasActiveRun] = await Promise.all([
      taskHasRun(ctx.db, session._id),
      hasActiveTaskRun(ctx.db, session),
    ]);
    return {
      hasRuns,
      hasActiveRun,
      deploymentStatus: session.deploymentStatus,
    };
  },
});

/** The given work sessions whose last run failed, in the order given. */
export const listFailedRunIds = authQuery({
  args: {
    repoId: v.id("githubRepos"),
    sessionIds: v.array(v.id("sessions")),
  },
  returns: v.array(v.id("sessions")),
  handler: async (ctx, args) => {
    if (!(await hasRepoAccess(ctx.db, args.repoId, ctx.userId))) return [];
    const failed = await Promise.all(
      [...new Set(args.sessionIds)].map(async (sessionId): Promise<Id<"sessions"> | null> => {
        if (!(await taskRunFailure(ctx.db, { _id: sessionId }))) return null;
        const session = await loadWorkSession(ctx.db, sessionId);
        if (!session) return null;
        const visible =
          session.repoId === args.repoId
            ? isTaskVisibleTo(session, ctx.userId)
            : await hasTaskAccess(ctx.db, session, ctx.userId);
        return visible ? sessionId : null;
      }),
    );
    const ids = new Set(failed);
    return args.sessionIds.filter((id) => ids.has(id));
  },
});
