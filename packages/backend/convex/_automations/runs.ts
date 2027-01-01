import { v } from "convex/values";
import { paginationOptsValidator, paginationResultValidator, type GenericDatabaseReader } from "convex/server";
import { internalMutation, internalQuery } from "../_generated/server";
import { internal } from "../_generated/api";
import {
  automationRunFields,
  automationFindingValidator,
  findingTriageValidator,
  runStatusValidator,
} from "../validators";
import { authMutation, scopedListQuery, type ScopedListCtx } from "../functions";
import { isTerminalRunStatus, latestAutomationRun, runBadge, unreadRun, updateRunBadge } from "./runStatus";
import { READ_PAGE_SIZE, pagedReader, readAllPages } from "../_shared/readLimits";
import type { DataModel, Doc, Id } from "../_generated/dataModel";
import {
  gatherAccessibleRepos,
  resolveSandboxRepoId,
} from "../_githubRepos/helpers";
import { automationAction } from "./systemAutomations";
import { queueRunEmail } from "./email";
import { automationsVisibleInRepo, loadRunWithAccess, storeRunActivity } from "./helpers";
import { stopAgentJob } from "../_agentJobs/slot";
import { syncCheckRunLater } from "./checkRun";
import { postRunCommentLater } from "./prComment";
import { runVideoUrl } from "./video";

async function canReadRuns(ctx: ScopedListCtx, automationId: Id<"automations">) {
  const automation = await ctx.db.get(automationId);
  if (!automation) return false;
  if (!(await ctx.canAccessRepo(automation.repoId))) throw new Error("Not authorized");
  return true;
}

export const hasActiveRun = scopedListQuery({
  args: { automationId: v.id("automations") },
  returns: v.boolean(),
  handler: async (ctx, { automationId }) => {
    if (!(await canReadRuns(ctx, automationId))) return false;
    const matches = await Promise.all((["queued", "running"] as const).map(status =>
      ctx.db.query("automationRuns")
        .withIndex("by_automation_and_status", q => q.eq("automationId", automationId).eq("status", status))
        .first(),
    ));
    return matches.some(Boolean);
  },
});

export const listRuns = scopedListQuery({
  args: { automationId: v.id("automations"), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(
    v.object({
      _id: v.id("automationRuns"),
      _creationTime: v.number(),
      ...automationRunFields,
      videoUrl: v.optional(v.string()),
    }),
  ),
  handler: async (ctx, args) => {
    if (!(await canReadRuns(ctx, args.automationId))) {
      return { page: [], isDone: true, continueCursor: "" };
    }
    const runs = await ctx.db
      .query("automationRuns")
      .withIndex("by_automation", (q) =>
        q.eq("automationId", args.automationId),
      )
      .order("desc")
      .paginate({ ...args.paginationOpts, numItems: Math.min(50, args.paginationOpts.numItems) });
    const page = await Promise.all(
      runs.page.map(async (run) => ({
        ...run,
        videoUrl: await runVideoUrl(ctx.storage, run),
      })),
    );
    return { ...runs, page };
  },
});

export const runActivity = scopedListQuery({
  args: { runId: v.id("automationRuns") },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, { runId }) => {
    const { run } = await loadRunWithAccess(ctx.db, ctx.userId, runId);
    return run.activityLogId ? (await ctx.db.get(run.activityLogId))?.log ?? null : run.activityLog ?? null;
  },
});

export const acknowledgeRun = authMutation({
  args: { runId: v.id("automationRuns") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { run } = await loadRunWithAccess(ctx.db, ctx.userId, args.runId);
    if (run.acknowledged) return null;
    await ctx.db.patch(args.runId, { acknowledged: true });
    await updateRunBadge(ctx.db, { ...run, acknowledged: true });
    return null;
  },
});

async function countUnreadForAutomations(
  db: GenericDatabaseReader<DataModel>,
  automationIds: Array<Id<"automations">>,
): Promise<number> {
  const unread = await Promise.all(automationIds.map(async automationId => {
    const badge = await runBadge(db, automationId);
    if (badge) return badge.unread;
    const latest = await latestAutomationRun(db, automationId);
    return latest !== null && unreadRun(latest);
  }));
  return unread.filter(Boolean).length;
}

export const countUnreadAll = scopedListQuery({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    const repos = await gatherAccessibleRepos(ctx.db, ctx.userId, false, ctx.person ? ctx.scope : null);
    const loadedRepoIds = new Set(repos.map((repo) => repo._id));
    const rowsByRepo = new Map<
      Id<"githubRepos">,
      Promise<Array<Doc<"automations">>>
    >();
    const loadRepoRows = (repoId: Id<"githubRepos">) => {
      const cached = rowsByRepo.get(repoId);
      if (cached) return cached;
      const rows = readAllPages((cursor) =>
        pagedReader(ctx.db)
          .query("automations")
          .withIndex("by_repo_deleted_creator_email", (q) =>
            q.eq("repoId", repoId).eq("deletedAt", undefined),
          )
          .paginate({ cursor, numItems: READ_PAGE_SIZE }),
      );
      rowsByRepo.set(repoId, rows);
      return rows;
    };
    const perRepo = await Promise.all(
      repos.map(async (repo) => {
        const parentId = repo.parentRepoId;
        const canonicalId =
          parentId === undefined
            ? repo._id
            : loadedRepoIds.has(parentId) || (await ctx.db.get(parentId))
              ? parentId
              : repo._id;
        return automationsVisibleInRepo(repo._id, canonicalId, loadRepoRows);
      }),
    );
    const automationIds = new Set<Id<"automations">>();
    for (const automations of perRepo) {
      for (const automation of automations) automationIds.add(automation._id);
    }
    return await countUnreadForAutomations(ctx.db, [...automationIds]);
  },
});

export const getAutomationData = internalQuery({
  args: { repoId: v.id("githubRepos") },
  returns: v.union(
    v.object({
      repoOwner: v.string(),
      repoName: v.string(),
      rootDirectory: v.string(),
      defaultBaseBranch: v.optional(v.string()),
      sandboxRepoId: v.id("githubRepos"),
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    const repo = await ctx.db.get(args.repoId);
    if (!repo) return null;
    return {
      repoOwner: repo.owner,
      repoName: repo.name,
      rootDirectory: repo.rootDirectory ?? "",
      defaultBaseBranch: repo.defaultBaseBranch,
      sandboxRepoId: await resolveSandboxRepoId(ctx.db, args.repoId),
    };
  },
});

/** Takes `activityLog` for workflows already in flight at the rollout that moved the log out. */
export const updateRunStatus = internalMutation({
  args: {
    runId: v.id("automationRuns"),
    status: runStatusValidator,
    error: v.optional(v.string()),
    resultSummary: v.optional(v.string()),
    prUrl: v.optional(v.string()),
    activityLog: v.optional(v.string()),
    findings: v.optional(v.array(automationFindingValidator)),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const current = await ctx.db.get(args.runId);
    if (!current) return null;
    if (isTerminalRunStatus(current.status)) {
      console.log(
        `[automations] updateRunStatus ignored runId=${args.runId} ${current.status} -> ${args.status}`,
      );
      return null;
    }
    const patch: Partial<Doc<"automationRuns">> = { status: args.status };
    if (args.error !== undefined) patch.error = args.error;
    if (args.resultSummary !== undefined)
      patch.resultSummary = args.resultSummary;
    if (args.prUrl !== undefined) patch.prUrl = args.prUrl;
    if (args.activityLog !== undefined) await storeRunActivity(ctx.db, current, args.activityLog);
    if (args.findings !== undefined) patch.findings = args.findings;
    if (isTerminalRunStatus(args.status)) {
      patch.finishedAt = Date.now();
    }
    await ctx.db.patch(args.runId, patch);
    if (isTerminalRunStatus(args.status)) await updateRunBadge(ctx.db, { ...current, status: args.status });
    await syncCheckRunLater(ctx, current);
    if (args.status === "success") await postRunCommentLater(ctx, current);

    if (args.findings !== undefined && args.findings.length > 0) {
      await ctx.scheduler.runAfter(
        0,
        internal.automationTriage.triageFindings,
        { runId: args.runId },
      );
    }

    if (args.status === "success") {
      const run = await ctx.db.get(args.runId);
      const automation = run ? await ctx.db.get(run.automationId) : null;
      if (
        run &&
        automation?.sendEmail === true &&
        automationAction(automation) === "run"
      ) {
        await queueRunEmail(ctx, run, automation);
      }
    }
    return null;
  },
});

/**
 * Records a run's VM as soon as it exists, so a cancel can delete it. False
 * when the run already ended: the caller then deletes the VM itself.
 */
export const claimRunSandbox = internalMutation({
  args: { runId: v.id("automationRuns"), sandboxId: v.string() },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const run = await ctx.db.get(args.runId);
    if (!run) return false;
    if (isTerminalRunStatus(run.status) && run.video?.status !== "making") {
      return false;
    }
    await ctx.db.patch(args.runId, { sandboxId: args.sandboxId });
    return true;
  },
});

export const getRunForTriage = internalQuery({
  args: { runId: v.id("automationRuns") },
  returns: v.union(
    v.null(),
    v.object({
      repoId: v.id("githubRepos"),
      findings: v.array(automationFindingValidator),
    }),
  ),
  handler: async (ctx, args) => {
    const run = await ctx.db.get(args.runId);
    if (!run || !run.findings || run.findings.length === 0) return null;
    return { repoId: run.repoId, findings: run.findings };
  },
});

export const setFindingsTriage = internalMutation({
  args: {
    runId: v.id("automationRuns"),
    triage: v.array(
      v.object({ id: v.string(), triage: findingTriageValidator }),
    ),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const run = await ctx.db.get(args.runId);
    if (!run || !run.findings) return null;
    const byId = new Map(args.triage.map((entry) => [entry.id, entry.triage]));
    await ctx.db.patch(args.runId, {
      findings: run.findings.map((finding) => {
        const triage = byId.get(finding.id);
        return triage ? { ...finding, triage } : finding;
      }),
    });
    return null;
  },
});

export const clearRunWorkflow = internalMutation({
  args: { runId: v.id("automationRuns") },
  returns: v.null(),
  handler: async (ctx, args) => {
    await ctx.db.patch(args.runId, { activeWorkflowId: undefined });
    return null;
  },
});

export const cancelRun = authMutation({
  args: { runId: v.id("automationRuns") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { run } = await loadRunWithAccess(ctx.db, ctx.userId, args.runId);
    if (isTerminalRunStatus(run.status)) return null;

    await stopAgentJob(
      ctx,
      { kind: "automation", id: args.runId },
      run.activeWorkflowId,
      { state: "cancelled" },
    );
    await ctx.db.patch(args.runId, {
      status: "cancelled",
      finishedAt: Date.now(),
      activeWorkflowId: undefined,
    });
    await syncCheckRunLater(ctx, run);
    return null;
  },
});
