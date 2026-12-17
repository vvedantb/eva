import { v } from "convex/values";
import type { Id } from "../_generated/dataModel";
import { internalMutation } from "../_generated/server";
import { maxTaskNumberOf } from "../_agentTasks/updateTask";
import { handTasksToCoordinator } from "../_projects/scheduler";
import { cancelProjectSchedules } from "../_projects/scheduledTasks";
import { syncProjectSession } from "../_sessions/ownedSession";
import { READ_PAGE_SIZE, pagedReader, readAllPages } from "../_shared/readLimits";

/**
 * One-off: carepulse "Assess ADR Impact on Agent Behavior" was split into
 * projects #15–#20 when a standalone session spawned many children before it
 * joined the first project. Move every task into #15 and archive the rest.
 *
 *   npx convex run _migrations/mergeAdrDuplicateProjects:merge \
 *     '{"dryRun":true}' --prod
 *   npx convex run _migrations/mergeAdrDuplicateProjects:merge \
 *     '{"dryRun":false}' --prod
 */
const KEEP: Id<"projects"> = "jn702mp94p78c8hh1d1nvcvv3d8m856s" as Id<"projects">;
const EMPTY: Id<"projects">[] = [
  "jn76h5af5n8tmwq9kv9hx9vezx8m9tm4",
  "jn7cskny79dm1s4fmr73wnkv258m9v3w",
  "jn76kbckzfk2czdf8c852peq518m8m3w",
  "jn71ay4ycv9as6vjn8zrns6q6s8m9y5v",
  "jn723tg2s2z03w6fqb9jnhqzqn8m816m",
] as Id<"projects">[];

export const merge = internalMutation({
  args: { dryRun: v.optional(v.boolean()) },
  returns: v.object({
    dryRun: v.boolean(),
    moved: v.array(v.id("agentTasks")),
    archived: v.array(v.id("projects")),
    skipped: v.array(v.string()),
  }),
  handler: async (ctx, args) => {
    const dryRun = args.dryRun === true;
    const keep = await ctx.db.get(KEEP);
    if (!keep) {
      return {
        dryRun,
        moved: [],
        archived: [],
        skipped: [`keep project ${KEEP} missing`],
      };
    }

    const keepTasks = await readAllPages((cursor) =>
      pagedReader(ctx.db)
        .query("agentTasks")
        .withIndex("by_project", (q) => q.eq("projectId", KEEP))
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    );
    let nextNumber = maxTaskNumberOf(keepTasks) + 1;
    const moved: Id<"agentTasks">[] = [];
    const skipped: string[] = [];

    for (const projectId of EMPTY) {
      const tasks = await readAllPages((cursor) =>
        pagedReader(ctx.db)
          .query("agentTasks")
          .withIndex("by_project", (q) => q.eq("projectId", projectId))
          .paginate({ cursor, numItems: READ_PAGE_SIZE }),
      );
      for (const task of tasks) {
        if (task.projectId === KEEP) continue;
        moved.push(task._id);
        if (dryRun) continue;
        await ctx.db.patch(task._id, {
          projectId: KEEP,
          taskNumber: nextNumber,
          updatedAt: Date.now(),
        });
        nextNumber += 1;
      }
    }

    if (!dryRun && moved.length > 0) {
      await handTasksToCoordinator(ctx, KEEP, moved);
    }

    const archived: Id<"projects">[] = [];
    for (const projectId of EMPTY) {
      const project = await ctx.db.get(projectId);
      if (!project) {
        skipped.push(`missing ${projectId}`);
        continue;
      }
      const leftover = await readAllPages((cursor) =>
        pagedReader(ctx.db)
          .query("agentTasks")
          .withIndex("by_project", (q) => q.eq("projectId", projectId))
          .paginate({ cursor, numItems: READ_PAGE_SIZE }),
      );
      if (!dryRun && leftover.length > 0) {
        skipped.push(
          `project ${project.numId} still has ${leftover.length} tasks`,
        );
        continue;
      }
      archived.push(projectId);
      if (dryRun || project.archivedAt !== undefined) continue;
      await cancelProjectSchedules(ctx, projectId);
      await ctx.db.patch(projectId, { archivedAt: Date.now() });
      await syncProjectSession(ctx, projectId);
    }

    return { dryRun, moved, archived, skipped };
  },
});
