import { READ_PAGE_SIZE, pagedReader, readAllPages } from "../_shared/readLimits";
import { v } from "convex/values";
import { internalQuery, internalMutation } from "../_generated/server";
import { internal } from "../_generated/api";
import type { GenericDatabaseReader } from "convex/server";
import type { DataModel, Doc, Id } from "../_generated/dataModel";
import { snapshotScheduleValidator } from "../validators";
import { authQuery, authMutation, getRepoWithAccess } from "../functions";
import { safeDeleteCron, safeReplaceCron } from "../cronManager";
import { computeSeedFingerprint } from "../_evaConfig/config";
import {
  DEFAULT_SANDBOX_PROVIDER,
  FALLBACK_GIT_BASE_BRANCH,
  type SandboxProviderKind,
} from "@eva/shared";
import { findSiblingsOf } from "../_githubRepos/helpers";
import type { SandboxKind } from "../_sandbox/provider";
import { sandboxProviderOf } from "../_sandbox/sandboxRef";
import { recordPreparedContents } from "./comparison";
import { preparedContentsValidator } from "./contents";

function resolveCronspec(schedule: string): string | null {
  if (schedule === "manual") return null;
  return schedule;
}

function providerOf(repo: Doc<"githubRepos"> | null): SandboxProviderKind {
  return repo?.sandboxProvider ?? DEFAULT_SANDBOX_PROVIDER;
}

function allBaseSnapshotIds(config: Doc<"repoSnapshots">): string[] {
  return [
    ...(config.baseSnapshotId === undefined ? [] : [config.baseSnapshotId]),
    ...(config.otherBaseSnapshotIds ?? []),
  ];
}

function baseSnapshotOn(
  config: Doc<"repoSnapshots">,
  provider: SandboxKind,
): string | undefined {
  return allBaseSnapshotIds(config).find(
    (id) => sandboxProviderOf(id) === provider,
  );
}

export async function findSnapshotForRepo(
  db: GenericDatabaseReader<DataModel>,
  repoId: Id<"githubRepos">,
): Promise<Doc<"repoSnapshots"> | null> {
  const appSpecific = await db
    .query("repoSnapshots")
    .withIndex("by_repo", (q) => q.eq("repoId", repoId))
    .first();
  if (appSpecific) return appSpecific;

  const repo = await db.get(repoId);
  if (!repo) return null;

  const siblings = await findSiblingsOf(db, repo);

  for (const sibling of siblings) {
    if (sibling._id === repoId) continue;
    const siblingSnapshot = await db
      .query("repoSnapshots")
      .withIndex("by_repo", (q) => q.eq("repoId", sibling._id))
      .first();
    if (siblingSnapshot) return siblingSnapshot;
  }

  return null;
}

export const getRepoSnapshot = authQuery({
  args: { repoId: v.id("githubRepos") },
  returns: v.union(
    v.object({
      _id: v.id("repoSnapshots"),
      _creationTime: v.number(),
      repoId: v.id("githubRepos"),
      schedule: snapshotScheduleValidator,
      enabled: v.optional(v.boolean()),
      cronJobId: v.optional(v.string()),
      buildCommands: v.optional(v.array(v.string())),
      seedCommands: v.optional(v.array(v.string())),
      baseSnapshotId: v.optional(v.string()),
      createdAt: v.number(),
      updatedAt: v.number(),
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    const repo = await getRepoWithAccess(ctx.db, args.repoId, ctx.userId);
    const config = await findSnapshotForRepo(ctx.db, args.repoId);
    if (!config) return null;
    const { otherBaseSnapshotIds: _others, ...shown } = config;
    return { ...shown, baseSnapshotId: baseSnapshotOn(config, providerOf(repo)) };
  },
});

export const getRepoSnapshotName = internalQuery({
  args: {
    repoId: v.id("githubRepos"),
    skipSeeded: v.optional(v.boolean()),
  },
  returns: v.union(
    v.object({
      snapshotName: v.string(),
      seededFingerprint: v.optional(v.string()),
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    const repo = await ctx.db.get(args.repoId);
    const provider = providerOf(repo);
    if (
      repo?.seededSnapshotName &&
      args.skipSeeded !== true &&
      sandboxProviderOf(repo.seededSnapshotName) === provider
    ) {
      return {
        snapshotName: repo.seededSnapshotName,
        seededFingerprint: repo.seededFingerprint,
      };
    }

    const snapshot = await findSnapshotForRepo(ctx.db, args.repoId);
    if (!snapshot) return null;

    const snapshotName = baseSnapshotOn(snapshot, provider);
    return snapshotName ? { snapshotName } : null;
  },
});

export async function findSeedableAppRepos(
  db: GenericDatabaseReader<DataModel>,
  repoSnapshotId: Id<"repoSnapshots">,
): Promise<Doc<"githubRepos">[]> {
  const config = await db.get(repoSnapshotId);
  if (!config) return [];
  const configRepo = await db.get(config.repoId);
  if (!configRepo) return [];
  const siblings = await findSiblingsOf(db, configRepo);
  const parentIds = new Set<Id<"githubRepos">>();
  for (const r of siblings) {
    if (r.parentRepoId) parentIds.add(r.parentRepoId);
  }
  return siblings.filter(
    (r) => (r.stopCommands?.length ?? 0) > 0 && !parentIds.has(r._id),
  );
}

export const getSeededAppStatus = authQuery({
  args: { repoSnapshotId: v.id("repoSnapshots") },
  returns: v.array(
    v.object({
      repoId: v.id("githubRepos"),
      app: v.optional(v.string()),
      owner: v.string(),
      name: v.string(),
      seededSnapshotName: v.union(v.string(), v.null()),
    }),
  ),
  handler: async (ctx, args) => {
    const config = await ctx.db.get(args.repoSnapshotId);
    if (!config) return [];
    await getRepoWithAccess(ctx.db, config.repoId, ctx.userId);
    const apps = await findSeedableAppRepos(ctx.db, args.repoSnapshotId);
    return apps.map((r) => ({
      repoId: r._id,
      app: r.rootDirectory,
      owner: r.owner,
      name: r.name,
      seededSnapshotName: r.seededSnapshotName ?? null,
    }));
  },
});

async function currentSeedFingerprint(
  db: GenericDatabaseReader<DataModel>,
  repo: Doc<"githubRepos">,
): Promise<string> {
  const snapshot = await findSnapshotForRepo(db, repo._id);
  return computeSeedFingerprint({
    build: snapshot?.buildCommands ?? [],
    seed: snapshot?.seedCommands ?? [],
    background: repo.backgroundCommands ?? [],
    stop: repo.stopCommands ?? [],
  });
}

export const getCurrentSeedFingerprint = internalQuery({
  args: { repoId: v.id("githubRepos") },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, args) => {
    const repo = await ctx.db.get(args.repoId);
    return repo ? await currentSeedFingerprint(ctx.db, repo) : null;
  },
});

const publicationResult = v.union(
  v.object({ kind: v.literal("published"), previous: v.union(v.string(), v.null()) }),
  v.object({ kind: v.literal("rejected"), discard: v.boolean() }),
);

async function ownsPublication(
  db: GenericDatabaseReader<DataModel>,
  buildId: Id<"snapshotBuilds"> | undefined,
  config: Doc<"repoSnapshots"> | null,
) {
  if (!buildId || !config) return false;
  const latest = await db
    .query("snapshotBuilds")
    .withIndex("by_repo_snapshot", (q) => q.eq("repoSnapshotId", config._id))
    .order("desc")
    .first();
  return latest?._id === buildId && latest.status === "running";
}

export const setSeededSnapshotName = internalMutation({
  args: {
    buildId: v.optional(v.id("snapshotBuilds")),
    repoId: v.id("githubRepos"),
    seededSnapshotName: v.union(v.string(), v.null()),
    seededFingerprint: v.optional(v.string()),
    contents: v.optional(v.union(preparedContentsValidator, v.null())),
  },
  returns: publicationResult,
  handler: async (ctx, args) => {
    const [repo, config] = await Promise.all([
      ctx.db.get(args.repoId),
      ctx.db
        .query("repoSnapshots")
        .withIndex("by_repo", (q) => q.eq("repoId", args.repoId))
        .first(),
    ]);
    if (!repo || !(await ownsPublication(ctx.db, args.buildId, config))) {
      return {
        kind: "rejected" as const,
        discard: repo?.seededSnapshotName !== args.seededSnapshotName,
      };
    }
    const seededFingerprint =
      args.seededFingerprint ?? (await currentSeedFingerprint(ctx.db, repo));
    await ctx.db.patch(args.repoId, {
      seededSnapshotName: args.seededSnapshotName ?? undefined,
      seededFingerprint: args.seededSnapshotName === null ? undefined : seededFingerprint,
    });
    await recordPreparedContents(ctx, {
      repoId: args.repoId,
      commands: seededFingerprint,
      contents: args.seededSnapshotName === null ? null : (args.contents ?? null),
    });
    return { kind: "published" as const, previous: repo.seededSnapshotName ?? null };
  },
});

export const getRepoSnapshotInternal = internalQuery({
  args: { repoSnapshotId: v.id("repoSnapshots") },
  returns: v.union(
    v.object({
      repoId: v.id("githubRepos"),
      branch: v.string(),
      buildCommands: v.optional(v.array(v.string())),
      seedCommands: v.optional(v.array(v.string())),
      baseSnapshotId: v.optional(v.string()),
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    const doc = await ctx.db.get(args.repoSnapshotId);
    if (!doc) return null;
    const repo = await ctx.db.get(doc.repoId);
    return {
      repoId: doc.repoId,
      branch: repo?.defaultBaseBranch ?? FALLBACK_GIT_BASE_BRANCH,
      buildCommands: doc.buildCommands,
      seedCommands: doc.seedCommands,
      baseSnapshotId: baseSnapshotOn(doc, providerOf(repo)),
    };
  },
});

export const listAllProtectedSnapshotIds = internalQuery({
  args: {},
  returns: v.array(v.string()),
  handler: async (ctx) => {
    const protectedIds = new Set<string>();
    const repos = await readAllPages((cursor) =>
      pagedReader(ctx.db)
        .query("githubRepos")
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    );
    for (const repo of repos) {
      if (repo.seededSnapshotName !== undefined) {
        protectedIds.add(repo.seededSnapshotName);
      }
      const snapConfig = await ctx.db
        .query("repoSnapshots")
        .withIndex("by_repo", (q) => q.eq("repoId", repo._id))
        .first();
      if (snapConfig) {
        for (const id of allBaseSnapshotIds(snapConfig)) protectedIds.add(id);
      }
    }
    return [...protectedIds];
  },
});

export const setBaseSnapshotId = internalMutation({
  args: {
    buildId: v.optional(v.id("snapshotBuilds")),
    repoSnapshotId: v.id("repoSnapshots"),
    baseSnapshotId: v.string(),
    contents: v.optional(v.union(preparedContentsValidator, v.null())),
  },
  returns: publicationResult,
  handler: async (ctx, args) => {
    const config = await ctx.db.get(args.repoSnapshotId);
    if (!config || !(await ownsPublication(ctx.db, args.buildId, config))) {
      return {
        kind: "rejected" as const,
        discard:
          !config || !allBaseSnapshotIds(config).includes(args.baseSnapshotId),
      };
    }
    const previous =
      baseSnapshotOn(config, sandboxProviderOf(args.baseSnapshotId)) ?? null;
    const others = allBaseSnapshotIds(config).filter((id) => id !== previous);
    await ctx.db.patch(args.repoSnapshotId, {
      baseSnapshotId: args.baseSnapshotId,
      otherBaseSnapshotIds: others.length > 0 ? others : undefined,
      updatedAt: Date.now(),
    });
    const repo = args.contents === undefined ? null : await ctx.db.get(config.repoId);
    if (repo) {
      await recordPreparedContents(ctx, {
        repoId: repo._id,
        commands: await currentSeedFingerprint(ctx.db, repo),
        contents: args.contents ?? null,
      });
    }
    return { kind: "published" as const, previous };
  },
});

export const saveRepoSnapshot = authMutation({
  args: {
    repoId: v.id("githubRepos"),
    schedule: snapshotScheduleValidator,
  },
  returns: v.id("repoSnapshots"),
  handler: async (ctx, args) => {
    await getRepoWithAccess(ctx.db, args.repoId, ctx.userId);
    await ctx.scheduler.runAfter(0, internal._evaConfig.sync.syncEvaConfig, {
      repoId: args.repoId,
    });
    const appSpecific = await ctx.db
      .query("repoSnapshots")
      .withIndex("by_repo", (q) => q.eq("repoId", args.repoId))
      .first();

    const cronName = `snapshot-rebuild-${args.repoId}`;

    if (appSpecific) {
      const cronspec = resolveCronspec(args.schedule);
      const cronJobId = await safeReplaceCron(ctx, {
        name: cronName,
        cronspec: cronspec && appSpecific.enabled === true ? cronspec : null,
        handler: internal.repoSnapshots.triggerScheduledBuild,
        args: { repoSnapshotId: appSpecific._id },
      });

      await ctx.db.patch(appSpecific._id, {
        schedule: args.schedule,
        cronJobId,
        updatedAt: Date.now(),
      });
      return appSpecific._id;
    }

    const repo = await ctx.db.get(args.repoId);
    if (repo) {
      const siblings = await findSiblingsOf(ctx.db, repo);

      for (const sibling of siblings) {
        if (sibling._id === args.repoId) continue;
        const siblingSnapshot = await ctx.db
          .query("repoSnapshots")
          .withIndex("by_repo", (q) => q.eq("repoId", sibling._id))
          .first();
        if (siblingSnapshot) {
          const now = Date.now();
          const id = await ctx.db.insert("repoSnapshots", {
            repoId: args.repoId,
            schedule: args.schedule,
            enabled: true,
            baseSnapshotId: baseSnapshotOn(siblingSnapshot, providerOf(repo)),
            createdAt: now,
            updatedAt: now,
          });

          const cronJobId = await safeReplaceCron(ctx, {
            name: cronName,
            cronspec: resolveCronspec(args.schedule),
            handler: internal.repoSnapshots.triggerScheduledBuild,
            args: { repoSnapshotId: id },
          });
          if (cronJobId) {
            await ctx.db.patch(id, { cronJobId });
          }
          return id;
        }
      }
    }

    const now = Date.now();
    const id = await ctx.db.insert("repoSnapshots", {
      repoId: args.repoId,
      schedule: args.schedule,
      enabled: true,
      createdAt: now,
      updatedAt: now,
    });

    const cronJobId = await safeReplaceCron(ctx, {
      name: cronName,
      cronspec: resolveCronspec(args.schedule),
      handler: internal.repoSnapshots.triggerScheduledBuild,
      args: { repoSnapshotId: id },
    });
    if (cronJobId) {
      await ctx.db.patch(id, { cronJobId });
    }

    return id;
  },
});


export const setSnapshotEnabled = authMutation({
  args: {
    repoSnapshotId: v.id("repoSnapshots"),
    enabled: v.boolean(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const config = await ctx.db.get(args.repoSnapshotId);
    if (!config) throw new Error("Snapshot config not found");
    await getRepoWithAccess(ctx.db, config.repoId, ctx.userId);

    const cronName = `snapshot-rebuild-${config.repoId}`;
    const cronJobId = await safeReplaceCron(ctx, {
      name: cronName,
      cronspec: args.enabled ? resolveCronspec(config.schedule) : null,
      handler: internal.repoSnapshots.triggerScheduledBuild,
      args: { repoSnapshotId: config._id },
    });

    await ctx.db.patch(args.repoSnapshotId, {
      enabled: args.enabled,
      cronJobId,
      updatedAt: Date.now(),
    });
    return null;
  },
});

export const deleteRepoSnapshot = authMutation({
  args: { repoSnapshotId: v.id("repoSnapshots") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const config = await ctx.db.get(args.repoSnapshotId);
    if (!config) return null;
    await getRepoWithAccess(ctx.db, config.repoId, ctx.userId);

    const cronName = `snapshot-rebuild-${config.repoId}`;
    await safeDeleteCron(ctx, cronName);

    await ctx.db.delete(args.repoSnapshotId);
    return null;
  },
});
