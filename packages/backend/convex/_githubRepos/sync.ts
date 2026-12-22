import { type ObjectType, v } from "convex/values";
import type { Doc } from "../_generated/dataModel";
import { type MutationCtx, internalMutation } from "../_generated/server";
import { hasRepoReferences, normalizePath } from "../repoUtils";
import { findReposByOwnerAndName } from "./helpers";
import { scheduleLogoSync } from "./logo";
import { READ_PAGE_SIZE, pagedReader, readAllPages } from "../_shared/readLimits";

const upsertArgs = {
  owner: v.string(),
  name: v.string(),
  installationId: v.number(),
  githubId: v.optional(v.number()),
  teamId: v.optional(v.id("teams")),
  rootDirectory: v.optional(v.string()),
  parentRepoId: v.optional(v.id("githubRepos")),
};
type UpsertArgs = ObjectType<typeof upsertArgs>;

async function findExistingRow(
  ctx: MutationCtx,
  args: UpsertArgs,
): Promise<Doc<"githubRepos"> | undefined> {
  const normalizedRoot = args.rootDirectory
    ? normalizePath(args.rootDirectory)
    : undefined;
  const matchesRoot = (r: Doc<"githubRepos">) =>
    r.rootDirectory === normalizedRoot;

  if (args.githubId !== undefined) {
    const byGithubId = await readAllPages((cursor) =>
      pagedReader(ctx.db)
        .query("githubRepos")
        .withIndex("by_github_id", (q) => q.eq("githubId", args.githubId))
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    );
    const match = byGithubId.find(matchesRoot);
    if (match) return match;
  }
  const byOwnerName = await findReposByOwnerAndName(ctx.db, args);
  return byOwnerName.find(matchesRoot);
}

export const upsert = internalMutation({
  args: upsertArgs,
  returns: v.id("githubRepos"),
  handler: async (ctx, args) => {
    const existing = await findExistingRow(ctx, args);
    if (existing) {
      await refreshRow(ctx, existing, args);
      return existing._id;
    }
    const repoId = await ctx.db.insert("githubRepos", {
      owner: args.owner,
      name: args.name,
      installationId: args.installationId,
      githubId: args.githubId,
      connected: true,
      teamId: args.teamId,
      rootDirectory: args.rootDirectory
        ? normalizePath(args.rootDirectory)
        : undefined,
      parentRepoId: args.parentRepoId,
      defaultBaseBranch: "staging",
    });
    await scheduleLogoSync(ctx, [repoId]);
    return repoId;
  },
});

export const syncDetectedApp = internalMutation({
  args: upsertArgs,
  returns: v.union(v.literal("kept"), v.literal("new")),
  handler: async (ctx, args) => {
    const existing = await findExistingRow(ctx, args);
    if (!existing) return "new";
    await refreshRow(ctx, existing, args);
    return "kept";
  },
});

async function refreshRow(
  ctx: MutationCtx,
  existing: Doc<"githubRepos">,
  args: UpsertArgs,
): Promise<void> {
  const updates: Partial<Doc<"githubRepos">> = { connected: true };
  if (args.teamId && !existing.teamId) updates.teamId = args.teamId;
  if (existing.installationId !== args.installationId) {
    updates.installationId = args.installationId;
  }
  if (existing.owner !== args.owner) updates.owner = args.owner;
  if (existing.name !== args.name) updates.name = args.name;
  if (args.githubId !== undefined && existing.githubId === undefined) {
    updates.githubId = args.githubId;
  }
  if (args.parentRepoId !== undefined && existing.parentRepoId === undefined) {
    updates.parentRepoId = args.parentRepoId;
  }
  await ctx.db.patch(existing._id, updates);
}

export const syncConnectedStatus = internalMutation({
  args: { connectedIds: v.array(v.id("githubRepos")) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const connectedSet = new Set(args.connectedIds);
    const all = await readAllPages((cursor) =>
      pagedReader(ctx.db)
        .query("githubRepos")
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    );

    for (const repo of all) {
      const shouldBeConnected = connectedSet.has(repo._id);
      if (repo.connected !== shouldBeConnected) {
        await ctx.db.patch(repo._id, { connected: shouldBeConnected });
      }
    }
    return null;
  },
});

export const cleanupStaleSubApps = internalMutation({
  args: {
    detectedApps: v.array(
      v.object({
        owner: v.string(),
        name: v.string(),
        paths: v.array(v.string()),
      }),
    ),
  },
  returns: v.object({ deletedCount: v.number() }),
  handler: async (ctx, args) => {
    let deletedCount = 0;

    for (const entry of args.detectedApps) {
      const normalizedPaths = new Set(
        entry.paths
          .map((p) => normalizePath(p))
          .filter((p): p is string => p !== undefined),
      );

      const rows = await findReposByOwnerAndName(ctx.db, entry);

      const subAppRows = rows.filter((r) => r.rootDirectory !== undefined);

      for (const row of subAppRows) {
        if (normalizedPaths.has(row.rootDirectory ?? "")) continue;
        if (row.connected === true) continue;
        if (row.connectedBy !== undefined) continue;

        const referenced = await hasRepoReferences(ctx, row._id);
        if (referenced) continue;

        await ctx.db.delete(row._id);
        deletedCount++;
      }
    }

    return { deletedCount };
  },
});

export const cleanupMonorepoRoots = internalMutation({
  args: {
    monorepos: v.array(
      v.object({
        owner: v.string(),
        name: v.string(),
      }),
    ),
  },
  returns: v.object({ deletedCount: v.number() }),
  handler: async (ctx, args) => {
    let deletedCount = 0;

    for (const entry of args.monorepos) {
      const rows = await findReposByOwnerAndName(ctx.db, entry);

      const rootRow = rows.find((r) => r.rootDirectory === undefined);
      if (!rootRow) continue;
      if (rootRow.connected === true) continue;
      if (rootRow.connectedBy !== undefined) continue;

      const referenced = await hasRepoReferences(ctx, rootRow._id);
      if (referenced) continue;

      await ctx.db.delete(rootRow._id);
      deletedCount++;
    }

    return { deletedCount };
  },
});
