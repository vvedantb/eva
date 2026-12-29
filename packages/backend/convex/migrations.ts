import { internal } from "./_generated/api";
import { pagedReader } from "./_shared/readLimits";
import { v } from "convex/values";
import { internalMutation } from "./_generated/server";
import { storeRunActivity } from "./_automations/helpers";
import { storeActivity } from "./_messages/activityLog";
import { repoTaskTags, seedRepoTaskTags } from "./_agentTasks/boardTags";
import { projectActivityFor } from "./_agentTasks/closeTimes";
import { latestAutomationRun, runBadge, unreadRun } from "./_automations/runStatus";
import { syncDocumentEntry } from "./_docs/list";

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

export const backfillDocumentEntries = internalMutation({
  args: { kind: v.optional(v.literal("document")), cursor: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, { kind, cursor }) => {
    const docs = await ctx.db.query("docs")
      .withIndex("by_kind_deleted_entry", q => q.eq("kind", kind)
        .eq("deletedAt", undefined).eq("listEntryId", undefined))
      .paginate({ cursor: cursor ?? null, numItems: 50, maximumBytesRead: 2_000_000 });
    for (const doc of docs.page) await syncDocumentEntry(ctx.db, doc);
    if (!docs.isDone || !kind) {
      await ctx.scheduler.runAfter(100, internal.migrations.backfillDocumentEntries,
        docs.isDone ? { kind: "document" } : { kind, cursor: docs.continueCursor });
    }
    return null;
  },
});

export const backfillAutomationBadges = internalMutation({
  args: { cursor: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, { cursor }) => {
    const { page, isDone, continueCursor } = await ctx.db.query("automations")
      .paginate({ cursor: cursor ?? null, numItems: 5, maximumBytesRead: 1_000_000 });
    for (const { _id: automationId, deletedAt } of page) {
      if (deletedAt !== undefined || await runBadge(ctx.db, automationId)) continue;
      const run = await latestAutomationRun(ctx.db, automationId);
      if (run) await ctx.db.insert("automationRunBadges", { automationId, runId: run._id, unread: unreadRun(run) });
    }
    if (!isDone) await ctx.scheduler.runAfter(100, internal.migrations.backfillAutomationBadges, { cursor: continueCursor });
    return null;
  },
});

/** Each row independently switches from live session reads to compact status reads. */
export const backfillProjectActivity = internalMutation({
  args: { cursor: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, { cursor }) => {
    const projects = await pagedReader(ctx.db).query("projects")
      .paginate({ cursor: cursor ?? null, numItems: 1 });
    const project = projects.page[0];
    if (!project) return null;
    const tasks = await ctx.db.query("sessions")
      .withIndex("by_project_activity", q => q.eq("projectId", project._id)
        .eq("workStatus", "in_progress").eq("deletedAt", undefined).eq("projectActivityId", undefined))
      .paginate({ cursor: null, numItems: 100, maximumBytesRead: 2_000_000 });
    for (const task of tasks.page) {
      const projectActivityId = await projectActivityFor(ctx.db, task);
      if (projectActivityId) await ctx.db.patch(task._id, { projectActivityId });
    }
    if (!projects.isDone) {
      await ctx.scheduler.runAfter(100, internal.migrations.backfillProjectActivity, {
        cursor: projects.continueCursor,
      });
    }
    return null;
  },
});

/** Only publish tag counts when the whole board fits in one transaction. */
export const backfillRepoTaskTags = internalMutation({
  args: { cursor: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, { cursor }) => {
    const repos = await pagedReader(ctx.db).query("githubRepos")
      .paginate({ cursor: cursor ?? null, numItems: 1 });
    const repo = repos.page[0];
    if (repo && !(await repoTaskTags(ctx.db, repo._id))) {
      const tasks = await ctx.db.query("sessions")
        .withIndex("by_repo_project_deleted_archived", q =>
          q.eq("repoId", repo._id).eq("projectId", undefined).eq("deletedAt", undefined))
        .paginate({ cursor: null, numItems: 8000, maximumBytesRead: 8_000_000 });
      if (tasks.isDone) await seedRepoTaskTags(ctx.db, repo._id, tasks.page);
    }
    if (!repos.isDone) {
      await ctx.scheduler.runAfter(100, internal.migrations.backfillRepoTaskTags, {
        cursor: repos.continueCursor,
      });
    }
    return null;
  },
});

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
