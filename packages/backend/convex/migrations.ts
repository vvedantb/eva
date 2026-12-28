import { internal } from "./_generated/api";
import { pagedReader } from "./_shared/readLimits";
import { v } from "convex/values";
import { internalMutation } from "./_generated/server";
import { storeRunActivity } from "./_automations/helpers";
import { storeActivity } from "./_messages/activityLog";

export {
  deleteRepoStep,
  deleteNonEvalucomRepos,
  deleteEvalucomRepos,
} from "./_migrations/deleteRepos";
export { migrateRepoSkillsToGithubMetadata } from "./_migrations/repoSkills";
export { removeSnapshotWarmupFields } from "./_migrations/removeSnapshotWarmupFields";
export { removeSessionStartupRequestedAt } from "./_migrations/removeSessionStartupRequestedAt";
export { removeProjectIdField } from "./_migrations/removeProjectIdField";
export {
  backfillNumIds,
  backfillNumIdsForEntityType,
} from "./_migrations/backfillNumIds";
export { backfillQueuedMessageOrder } from "./_migrations/backfillQueuedMessageOrder";
export { backfillEvaPrRecapOrigin } from "./_migrations/backfillEvaPrRecapOrigin";
export { excludeConvexUrlFromSandbox } from "./_migrations/excludeConvexUrlFromSandbox";
export { backfillExperimentalFlags } from "./_migrations/backfillExperimentalFlags";
export { moveProjectsOffSeededTeam } from "./_migrations/projectPersonalAccounts";
export { backfillTaskFailures } from "./_migrations/taskFailures";
export { backfillInboxEmails, backfillInboxProjects, backfillInboxScopes, refreshInboxScope } from "./_migrations/inbox";

/** Move recent run logs once. Older history remains readable inline. */
export const foldRecentRunActivity = internalMutation({
  args: {},
  returns: v.object({ scanned: v.number(), moved: v.number(), characters: v.number() }),
  handler: async ({ db }) => {
    const { page } = await db.query("automationRuns").order("desc").paginate({
      cursor: null, numItems: 150, maximumBytesRead: 4_000_000,
    });
    let moved = 0;
    let characters = 0;
    for (const run of page) {
      if (!run.activityLog || run.activityLogId) continue;
      await storeRunActivity(db, run, run.activityLog);
      moved++;
      characters += run.activityLog.length;
    }
    return { scanned: page.length, moved, characters };
  },
});

/** One bounded page for chats still open at rollout. Cold history stays inline. */
export const foldRecentActivity = internalMutation({
  args: {},
  returns: v.object({ scanned: v.number(), folded: v.number() }),
  handler: async ({ db }) => {
    const { page } = await db.query("messages").order("desc").paginate({
      cursor: null,
      numItems: 250,
      maximumBytesRead: 4_000_000,
    });
    let folded = 0;
    for (const message of page) {
      if (message.role !== "assistant" || !message.finishedAt || message.foldedActivity) continue;
      const patch = await storeActivity(db, message, message.activityLog);
      if (!patch.foldedActivity) continue;
      await db.patch(message._id, patch);
      folded++;
    }
    return { scanned: page.length, folded };
  },
});

/**
 * Only publish a count when the entire project fits in one bounded read.
 * Larger projects retain the existing calculation.
 */
export const backfillProjectDoneCounts = internalMutation({
  args: { cursor: v.optional(v.string()) },
  returns: v.boolean(),
  handler: async (ctx, { cursor }) => {
    const projects = await pagedReader(ctx.db).query("projects")
      .paginate({ cursor: cursor ?? null, numItems: 1 });
    const project = projects.page[0];
    if (!project) return false;
    if (project.doneTaskCount === undefined) {
      const tasks = await ctx.db.query("sessions")
        .withIndex("by_project_workStatus_deleted_retries", q =>
          q.eq("projectId", project._id).eq("workStatus", "done").eq("deletedAt", undefined))
        .paginate({ cursor: null, numItems: 2000, maximumBytesRead: 4_000_000 });
      if (tasks.isDone) await ctx.db.patch(project._id, { doneTaskCount: tasks.page.length });
    }
    if (!projects.isDone) {
      await ctx.scheduler.runAfter(100, internal.migrations.backfillProjectDoneCounts, {
        cursor: projects.continueCursor,
      });
    }
    return true;
  },
});
