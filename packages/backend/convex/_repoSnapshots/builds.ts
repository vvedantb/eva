import { v } from "convex/values";
import {
  internalMutation,
  internalQuery,
  type MutationCtx,
} from "../_generated/server";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import {
  seededAppStatusValidator,
  snapshotBuildFields,
} from "../validators";
import { authQuery, authMutation, getRepoWithAccess } from "../functions";
import { workflow, cancelTrackedWorkflow } from "../workflowManager";
import { sanitizeSeededApps } from "./sanitizeSeededApps";
import { findSiblingsOf } from "../_githubRepos/helpers";
import { listSandboxOwnerRows } from "../_sandbox/owner";

const snapshotBuildReturnValidator = v.object({
  _id: v.id("snapshotBuilds"),
  _creationTime: v.number(),
  ...snapshotBuildFields,
});

const STALE_BUILD_MS = 30 * 60 * 1000;
const MAX_CRON_RETRIES = 2;

async function resolveBuildKind(
  ctx: {
    db: { get: (id: Id<"githubRepos">) => Promise<Doc<"githubRepos"> | null> };
  },
  repoId: Id<"githubRepos">,
): Promise<"base" | "seeded"> {
  const repo = await ctx.db.get(repoId);
  return (repo?.stopCommands?.length ?? 0) > 0 ? "seeded" : "base";
}

async function abandonBuild(
  ctx: MutationCtx,
  build: Doc<"snapshotBuilds">,
  error: string,
): Promise<void> {
  await cancelTrackedWorkflow(ctx, build.workflowId);
  await ctx.db.patch(build._id, {
    status: "error",
    error,
    completedAt: Date.now(),
  });
  if (build.prepSandbox) {
    await ctx.scheduler.runAfter(
      0,
      internal.snapshotActions.deleteSeedPrepSandbox,
      build.prepSandbox,
    );
  }
}

/**
 * Records the VM a running build prepares, so ending the build early deletes
 * it. False when the build already ended: the caller then deletes the VM.
 */
export const claimPrepSandbox = internalMutation({
  args: {
    buildId: v.id("snapshotBuilds"),
    sandboxId: v.string(),
    repoId: v.id("githubRepos"),
  },
  returns: v.boolean(),
  handler: async (ctx, { buildId, ...prepSandbox }) => {
    const build = await ctx.db.get(buildId);
    if (build?.status !== "running") return false;
    await ctx.db.patch(buildId, { prepSandbox });
    return true;
  },
});

async function expireStaleBuild(
  ctx: MutationCtx,
  runningBuild: Doc<"snapshotBuilds"> | null,
): Promise<boolean> {
  if (!runningBuild || runningBuild.status !== "running") return false;
  if (Date.now() - runningBuild.startedAt > STALE_BUILD_MS) {
    await abandonBuild(
      ctx,
      runningBuild,
      `Build timed out (exceeded ${STALE_BUILD_MS / 60_000} minutes)`,
    );
    return false;
  }
  return true;
}

function sanitizeBuildForReturn(build: Doc<"snapshotBuilds">) {
  return {
    ...build,
    seededApps: sanitizeSeededApps(build.seededApps),
  };
}

export const listBuilds = authQuery({
  args: { repoSnapshotId: v.id("repoSnapshots") },
  returns: v.array(snapshotBuildReturnValidator),
  handler: async (ctx, args) => {
    const config = await ctx.db.get(args.repoSnapshotId);
    if (!config) throw new Error("Snapshot config not found");
    await getRepoWithAccess(ctx.db, config.repoId, ctx.userId);
    const builds = await ctx.db
      .query("snapshotBuilds")
      .withIndex("by_repo_snapshot", (q) =>
        q.eq("repoSnapshotId", args.repoSnapshotId),
      )
      .order("desc")
      .take(20);
    return builds.map(sanitizeBuildForReturn);
  },
});

export const getBuild = authQuery({
  args: { buildId: v.id("snapshotBuilds") },
  returns: v.union(snapshotBuildReturnValidator, v.null()),
  handler: async (ctx, args) => {
    const build = await ctx.db.get(args.buildId);
    if (!build) {
      return null;
    }
    const config = await ctx.db.get(build.repoSnapshotId);
    if (!config) return null;
    await getRepoWithAccess(ctx.db, config.repoId, ctx.userId);
    return sanitizeBuildForReturn(build);
  },
});

export const triggerScheduledBuild = internalMutation({
  args: {
    repoSnapshotId: v.id("repoSnapshots"),
    disableRetries: v.optional(v.boolean()),
    forceImageRebuild: v.optional(v.boolean()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const config = await ctx.db.get(args.repoSnapshotId);
    if (!config) return null;

    const repo = await ctx.db.get(config.repoId);
    if (repo?.hidden === true && args.disableRetries !== true) return null;

    const runningBuild = await ctx.db
      .query("snapshotBuilds")
      .withIndex("by_repo_snapshot", (q) =>
        q.eq("repoSnapshotId", args.repoSnapshotId),
      )
      .order("desc")
      .first();

    if (await expireStaleBuild(ctx, runningBuild)) return null;

    const now = Date.now();
    const kind = await resolveBuildKind(ctx, config.repoId);
    const buildId = await ctx.db.insert("snapshotBuilds", {
      repoSnapshotId: args.repoSnapshotId,
      status: "running",
      triggeredBy: args.disableRetries === true ? "manual" : "cron",
      kind,
      logs: "",
      startedAt: now,
    });

    const workflowId = await workflow.start(
      ctx,
      internal.snapshotWorkflow.snapshotBuildWorkflow,
      {
        fencedPublication: true,
        buildId,
        repoSnapshotId: args.repoSnapshotId,
        forceImageRebuild: args.forceImageRebuild,
      },
    );
    await ctx.db.patch(buildId, { workflowId });

    return null;
  },
});

export const listReferencedSandboxIds = internalQuery({
  args: { sandboxIds: v.array(v.string()) },
  returns: v.array(v.string()),
  handler: async (ctx, args) => {
    const referenced: string[] = [];
    for (const sandboxId of args.sandboxIds) {
      const rows = await listSandboxOwnerRows(ctx.db, sandboxId);
      if (rows.sessions.length + rows.automationRuns.length > 0) {
        referenced.push(sandboxId);
      }
    }
    return referenced;
  },
});

/** Manually starts a new snapshot build, failing if one is already running. */
export const startBuild = authMutation({
  args: {
    repoSnapshotId: v.id("repoSnapshots"),
    appRepoId: v.optional(v.id("githubRepos")),
  },
  returns: v.id("snapshotBuilds"),
  handler: async (ctx, args) => {
    const sharedConfig = await ctx.db.get(args.repoSnapshotId);
    if (!sharedConfig) throw new Error("Snapshot config not found");
    await getRepoWithAccess(ctx.db, sharedConfig.repoId, ctx.userId);

    let config = sharedConfig;
    const effectiveAppRepoId = args.appRepoId ?? sharedConfig.repoId;
    await getRepoWithAccess(ctx.db, effectiveAppRepoId, ctx.userId);
    if (effectiveAppRepoId !== sharedConfig.repoId) {
      const appSpecific = await ctx.db
        .query("repoSnapshots")
        .withIndex("by_repo", (q) => q.eq("repoId", effectiveAppRepoId))
        .first();
      if (appSpecific) {
        config = appSpecific;
      } else {
        const now = Date.now();
        const id = await ctx.db.insert("repoSnapshots", {
          repoId: effectiveAppRepoId,
          schedule: sharedConfig.schedule,
          enabled: sharedConfig.enabled ?? true,
          buildCommands: sharedConfig.buildCommands,
          seedCommands: sharedConfig.seedCommands,
          createdAt: now,
          updatedAt: now,
        });
        const created = await ctx.db.get(id);
        if (!created) throw new Error("Failed to create app snapshot config");
        config = created;
      }
    }

    const runningBuild = await ctx.db
      .query("snapshotBuilds")
      .withIndex("by_repo_snapshot", (q) => q.eq("repoSnapshotId", config._id))
      .order("desc")
      .first();

    if (await expireStaleBuild(ctx, runningBuild)) {
      throw new Error("A build is already running for this snapshot");
    }

    const now = Date.now();
    const kind = await resolveBuildKind(ctx, effectiveAppRepoId);
    const buildId = await ctx.db.insert("snapshotBuilds", {
      repoSnapshotId: config._id,
      status: "running",
      triggeredBy: "manual",
      kind,
      logs: "",
      startedAt: now,
    });

    const workflowId = await workflow.start(
      ctx,
      internal.snapshotWorkflow.snapshotBuildWorkflow,
      {
        fencedPublication: true,
        buildId,
        repoSnapshotId: config._id,
        appRepoId: effectiveAppRepoId,
        forceImageRebuild: true,
      },
    );
    await ctx.db.patch(buildId, { workflowId });

    return buildId;
  },
});

export const startBuildForRepo = internalMutation({
  args: { repoId: v.id("githubRepos") },
  returns: v.id("snapshotBuilds"),
  handler: async (ctx, args) => {
    const appSpecific = await ctx.db
      .query("repoSnapshots")
      .withIndex("by_repo", (q) => q.eq("repoId", args.repoId))
      .first();

    let repoSnapshotId = appSpecific?._id;
    if (!repoSnapshotId) {
      const repo = await ctx.db.get(args.repoId);
      if (!repo) throw new Error("Repo not found");
      const siblings = await findSiblingsOf(ctx.db, repo);
      let shared: Doc<"repoSnapshots"> | null = null;
      for (const sibling of siblings) {
        if (sibling._id === args.repoId) continue;
        const siblingSnapshot = await ctx.db
          .query("repoSnapshots")
          .withIndex("by_repo", (q) => q.eq("repoId", sibling._id))
          .first();
        if (siblingSnapshot) {
          shared = siblingSnapshot;
          break;
        }
      }
      if (!shared) throw new Error("No snapshot config found for this repo");
      const now = Date.now();
      repoSnapshotId = await ctx.db.insert("repoSnapshots", {
        repoId: args.repoId,
        schedule: shared.schedule,
        enabled: shared.enabled ?? true,
        buildCommands: shared.buildCommands,
        seedCommands: shared.seedCommands,
        createdAt: now,
        updatedAt: now,
      });
    }

    const runningBuild = await ctx.db
      .query("snapshotBuilds")
      .withIndex("by_repo_snapshot", (q) =>
        q.eq("repoSnapshotId", repoSnapshotId),
      )
      .order("desc")
      .first();
    if (await expireStaleBuild(ctx, runningBuild)) {
      throw new Error("A build is already running for this snapshot");
    }

    const now = Date.now();
    const kind = await resolveBuildKind(ctx, args.repoId);
    const buildId = await ctx.db.insert("snapshotBuilds", {
      repoSnapshotId,
      status: "running",
      triggeredBy: "manual",
      kind,
      logs: "",
      startedAt: now,
    });

    const workflowId = await workflow.start(
      ctx,
      internal.snapshotWorkflow.snapshotBuildWorkflow,
      {
        fencedPublication: true,
        buildId,
        repoSnapshotId,
        appRepoId: args.repoId,
      },
    );
    await ctx.db.patch(buildId, { workflowId });

    return buildId;
  },
});

export const completeBuild = internalMutation({
  args: {
    buildId: v.id("snapshotBuilds"),
    status: v.union(v.literal("success"), v.literal("error")),
    logs: v.string(),
    error: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const build = await ctx.db.get(args.buildId);
    if (!build) return null;

    if (build.status !== "running") return null;

    await ctx.db.patch(args.buildId, {
      status: args.status,
      logs: build.logs + args.logs,
      error: args.error,
      completedAt: Date.now(),
    });
    if (
      args.status === "error" &&
      build.triggeredBy === "cron" &&
      (build.retryCount ?? 0) < MAX_CRON_RETRIES
    ) {
      const retryCount = (build.retryCount ?? 0) + 1;
      const now = Date.now();
      const retryBuildId = await ctx.db.insert("snapshotBuilds", {
        repoSnapshotId: build.repoSnapshotId,
        status: "running",
        triggeredBy: "cron",
        kind: build.kind,
        logs: `Retry ${retryCount}/${MAX_CRON_RETRIES} after failure: ${args.error ?? "unknown error"}\n`,
        startedAt: now,
        retryCount,
      });
      const retryWorkflowId = await workflow.start(
        ctx,
        internal.snapshotWorkflow.snapshotBuildWorkflow,
        {
          fencedPublication: true,
          buildId: retryBuildId,
          repoSnapshotId: build.repoSnapshotId,
        },
      );
      await ctx.db.patch(retryBuildId, { workflowId: retryWorkflowId });
    }
    return null;
  },
});

export const cancelBuild = authMutation({
  args: {
    buildId: v.id("snapshotBuilds"),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const build = await ctx.db.get(args.buildId);
    if (!build) throw new Error("Build not found");
    const config = await ctx.db.get(build.repoSnapshotId);
    if (!config) throw new Error("Snapshot config not found");
    await getRepoWithAccess(ctx.db, config.repoId, ctx.userId);

    if (build.status !== "running") {
      throw new Error("Build is not running");
    }

    await abandonBuild(ctx, build, "Cancelled by user");
    return null;
  },
});

export const appendLogs = internalMutation({
  args: {
    buildId: v.id("snapshotBuilds"),
    chunk: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const build = await ctx.db.get(args.buildId);
    if (build?.status !== "running") return null;
    await ctx.db.patch(args.buildId, {
      logs: build.logs + args.chunk,
    });
    return null;
  },
});

export const recordSeededApp = internalMutation({
  args: {
    buildId: v.id("snapshotBuilds"),
    repoId: v.id("githubRepos"),
    status: seededAppStatusValidator,
    seededSnapshotName: v.union(v.string(), v.null()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const build = await ctx.db.get(args.buildId);
    if (build?.status !== "running") return null;
    const repo = await ctx.db.get(args.repoId);
    const seededApps = [
      ...(build.seededApps ?? []).filter((a) => a.repoId !== args.repoId),
      {
        repoId: args.repoId,
        app: repo?.rootDirectory,
        status: args.status,
        seededSnapshotName: args.seededSnapshotName,
      },
    ];
    await ctx.db.patch(args.buildId, { seededApps });
    return null;
  },
});
