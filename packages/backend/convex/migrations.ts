import { internal } from "./_generated/api";
import { syncProviderVars } from "./_envVars/documentStore";
import { pagedReader, WIDE_LIMIT } from "./_shared/readLimits";
import { v } from "convex/values";
import { internalMutation } from "./_generated/server";
import { storeRunActivity } from "./_automations/helpers";
import { storeActivity } from "./_messages/activityLog";
import { recentProjectChats } from "./chatRecaps";
import { seedProjectMeter } from "./_logs/projectMeter";
import { seedProjectSources } from "./_chatSource/projectSessions";
import { repoTaskTags, seedRepoTaskTags } from "./_agentTasks/boardTags";
import { boardCounts, seedBoardCounts } from "./_agentTasks/boardCounts";
import { projectActivityFor } from "./_agentTasks/closeTimes";
import { queuedTaskRun } from "./_agentTasks/taskRunStatus";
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

export const backfillSandboxProviderVars = internalMutation({
  args: {
    table: v.union(v.literal("repoEnvVars"), v.literal("teamEnvVars")),
    cursor: v.optional(v.string()),
  },
  returns: v.object({ rows: v.number(), done: v.boolean() }),
  handler: async ({ db, scheduler }, { table, cursor }) => {
    const page = await db.query(table).paginate({
      cursor: cursor ?? null, numItems: 25, maximumBytesRead: 2_000_000,
    });
    await Promise.all(page.page.map(doc =>
      syncProviderVars(db, "repoId" in doc ? doc.repoId : doc.teamId, doc.vars),
    ));
    if (!page.isDone) {
      await scheduler.runAfter(100, internal.migrations.backfillSandboxProviderVars, { table, cursor: page.continueCursor });
    }
    return { rows: page.page.length, done: page.isDone };
  },
});

export const indexQueuedTaskRuns = internalMutation({
  args: { cursor: v.optional(v.string()) },
  returns: v.number(),
  handler: async ({ db, scheduler }, { cursor }) => {
    const page = await queuedTaskRun(db, undefined).paginate({
      cursor: cursor ?? null, numItems: 25, maximumBytesRead: 2_000_000,
    });
    const indexed = await Promise.all(page.page.map(async (row) => {
      const chatId = db.normalizeId("sessionChats", row.parentId);
      const taskSessionId = chatId ? (await db.get(chatId))?.sessionId : db.normalizeId("sessions", row.parentId);
      if (!taskSessionId) return false;
      await db.patch(row._id, { taskSessionId });
      return true;
    }));
    if (!page.isDone) {
      await scheduler.runAfter(100, internal.migrations.indexQueuedTaskRuns, { cursor: page.continueCursor });
    }
    return indexed.filter(Boolean).length;
  },
});

export const rebuildProjectMeter = internalMutation({
  args: { projectId: v.id("projects") },
  returns: v.null(),
  handler: async ({ db }, { projectId }) => {
    if (await db.get(projectId)) await seedProjectMeter(db, projectId);
    return null;
  },
});

export const indexProjectSources = internalMutation({
  args: { projectId: v.id("projects") },
  returns: v.null(),
  handler: async ({ db }, { projectId }) => {
    if (await db.get(projectId)) await seedProjectSources(db, projectId);
    return null;
  },
});

export const backfillProjectReads = internalMutation({
  args: { cursor: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, { cursor }) => {
    const projects = await ctx.db.query("projects").paginate({ cursor: cursor ?? null, numItems: 20 });
    await Promise.all(projects.page.flatMap(({ _id: projectId }, i) => [
      ctx.scheduler.runAfter(150 * i, internal.migrations.rebuildProjectMeter, { projectId }),
      ctx.scheduler.runAfter(150 * i + 75, internal.migrations.indexProjectSources, { projectId }),
    ]));
    if (!projects.isDone) {
      await ctx.scheduler.runAfter(3000, internal.migrations.backfillProjectReads, { cursor: projects.continueCursor });
    }
    return null;
  },
});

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

/** Only publish counts when the whole board fits in one transaction. */
export const backfillRepoTaskTags = internalMutation({
  args: { cursor: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, { cursor }) => {
    const repos = await pagedReader(ctx.db).query("githubRepos")
      .paginate({ cursor: cursor ?? null, numItems: 1 });
    const repo = repos.page[0];
    if (!repo) return null;
    const [tags, counts] = await Promise.all([
      repoTaskTags(ctx.db, repo._id),
      boardCounts(ctx.db, repo._id),
    ]);
    if (!tags || !counts) {
      const tasks = await ctx.db.query("sessions")
        .withIndex("by_repo_project_deleted_archived", q =>
          q.eq("repoId", repo._id).eq("projectId", undefined).eq("deletedAt", undefined))
        .paginate({ cursor: null, numItems: 8000, maximumBytesRead: 8_000_000 });
      if (tasks.isDone) {
        await Promise.all([
          tags ? null : seedRepoTaskTags(ctx.db, repo._id, tasks.page),
          counts ? null : seedBoardCounts(ctx.db, repo._id, tasks.page),
        ]);
      }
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

/** A recent visit can reopen an old conversation whose replies predate activity folding. */
export const foldVisitedChats = internalMutation({
  args: { since: v.number() },
  returns: v.number(),
  handler: async (ctx, { since }) => {
    const reads = await ctx.db.query("chatReads").order("desc").take(WIDE_LIMIT);
    const visited = reads
      .filter(row => Math.max(row.lastReadAt, row.lastVisitedAt ?? 0) >= since)
      .map(row => ctx.db.normalizeId("sessionChats", row.parentId))
      .filter(id => id !== null);
    const direct = [...new Set(visited)].slice(0, 200);
    const projects = await Promise.all(direct.map(async id => {
      const chat = await ctx.db.get(id);
      return chat ? (await ctx.db.get(chat.sessionId))?.coordinatorOf : undefined;
    }));
    const projectIds = [...new Set(projects.filter(id => id !== undefined))].slice(0, 10);
    const children = await Promise.all(projectIds.map(id => recentProjectChats(ctx.db, id, 0)));
    const chats = [...new Set([...direct, ...children.flat().map(chat => chat.parentId)])].slice(0, 200);
    await Promise.all(chats.map((parentId, i) =>
      ctx.scheduler.runAfter(i * 150, internal.migrations.foldRecentActivity, { parentId }),
    ));
    return chats.length;
  },
});

/** Inspect up to 60 recent assistant replies per legacy chat, in bounded transactions. */
export const foldRecentActivity = internalMutation({
  args: {
    parentId: v.optional(v.id("sessionChats")),
    continuation: v.optional(v.object({ cursor: v.string(), remaining: v.number() })),
  },
  returns: v.object({ scanned: v.number(), folded: v.number() }),
  handler: async ({ db, scheduler }, { parentId, continuation }) => {
    if (parentId) {
      const chat = await db.get(parentId);
      if (!chat || chat.activityHistoryChecked) return { scanned: 0, folded: 0 };
    }
    const rows = parentId
      ? db.query("messages").withIndex("by_parent_and_role", q => q.eq("parentId", parentId).eq("role", "assistant"))
      : db.query("messages");
    const limit = continuation?.remaining ?? (parentId ? 60 : 250);
    const { page, isDone, continueCursor } = await rows.order("desc").paginate({
      cursor: continuation?.cursor ?? null,
      numItems: limit,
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
    if (parentId) {
      if (!isDone && page.length > 0 && page.length < limit) {
        await scheduler.runAfter(150, internal.migrations.foldRecentActivity, {
          parentId, continuation: { cursor: continueCursor, remaining: limit - page.length },
        });
      } else {
        await db.patch(parentId, { activityHistoryChecked: true });
      }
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
