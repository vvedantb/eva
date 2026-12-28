import { v } from "convex/values";
import { internalQuery } from "../_generated/server";

export const getAppRunCommands = internalQuery({
  args: { repoId: v.id("githubRepos") },
  returns: v.union(
    v.object({
      rootDirectory: v.optional(v.string()),
      startupCommands: v.array(v.string()),
      backgroundCommands: v.array(v.string()),
      stopCommands: v.array(v.string()),
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    const repo = await ctx.db.get(args.repoId);
    if (!repo) return null;
    return {
      rootDirectory: repo.rootDirectory,
      startupCommands: repo.startupCommands ?? [],
      backgroundCommands: repo.backgroundCommands ?? [],
      stopCommands: repo.stopCommands ?? [],
    };
  },
});

export const getRepo = internalQuery({
  args: { repoId: v.id("githubRepos") },
  returns: v.union(
    v.object({
      owner: v.string(),
      name: v.string(),
      installationId: v.number(),
      stopCommands: v.optional(v.array(v.string())),
      seededSnapshotName: v.optional(v.string()),
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    const repo = await ctx.db.get(args.repoId);
    if (!repo) return null;
    return {
      owner: repo.owner,
      name: repo.name,
      installationId: repo.installationId,
      stopCommands: repo.stopCommands,
      seededSnapshotName: repo.seededSnapshotName,
    };
  },
});
