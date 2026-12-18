import { v } from "convex/values";
import type { Id } from "../_generated/dataModel";
import {
  authQuery,
  hasRepoAccess,
  hasTaskAccess,
  isTaskVisibleTo,
} from "../functions";
import { deploymentStatusValidator } from "../validators";
import { findWorkSession } from "../_sessions/owner";
import { taskHasRun } from "./runSummary";
import { hasActiveTaskRun, taskRunFailure } from "./taskRunStatus";

export const getRunFacts = authQuery({
  args: { taskId: v.id("agentTasks") },
  returns: v.union(
    v.object({
      hasRuns: v.boolean(),
      hasActiveRun: v.boolean(),
      deploymentStatus: v.optional(deploymentStatusValidator),
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    const task = await ctx.db.get(args.taskId);
    if (!task || !(await hasTaskAccess(ctx.db, task, ctx.userId))) return null;
    const [session, hasRuns, hasActiveRun] = await Promise.all([
      findWorkSession(ctx.db, { kind: "task", task }),
      taskHasRun(ctx.db, task._id),
      hasActiveTaskRun(ctx.db, task),
    ]);
    return {
      hasRuns,
      hasActiveRun,
      deploymentStatus: session?.deploymentStatus,
    };
  },
});

export const getTaskIdsWithFailedRun = authQuery({
  args: {
    repoId: v.id("githubRepos"),
    taskIds: v.array(v.id("agentTasks")),
  },
  returns: v.array(v.id("agentTasks")),
  handler: async (ctx, args) => {
    if (!(await hasRepoAccess(ctx.db, args.repoId, ctx.userId))) return [];
    const failed = await Promise.all(
      [...new Set(args.taskIds)].map(async (taskId): Promise<Id<"agentTasks"> | null> => {
        if (!(await taskRunFailure(ctx.db, { _id: taskId }))) return null;
        const task = await ctx.db.get(taskId);
        if (!task) return null;
        const visible =
          task.repoId === args.repoId
            ? isTaskVisibleTo(task, ctx.userId)
            : await hasTaskAccess(ctx.db, task, ctx.userId);
        return visible ? taskId : null;
      }),
    );
    const ids = new Set(failed);
    return args.taskIds.filter(id => ids.has(id));
  },
});
