import { v } from "convex/values";
import { internalQuery } from "../_generated/server";
import { userAuth } from "../_auth/currentUser";
import { repoConnectorSettingValidator } from "../validators";

export const getRepoConnectorSettings = internalQuery({
  args: { repoId: v.id("githubRepos") },
  returns: v.array(repoConnectorSettingValidator),
  handler: async (ctx, args) =>
    (await ctx.db.get(args.repoId))?.connectors ?? [],
});

/** The Eva user and repo behind a sandbox MCP token, for the connector gateway. */
export const getGatewayCaller = internalQuery({
  args: { clerkUserId: v.string(), repoId: v.string() },
  returns: v.union(
    v.object({
      userId: v.id("users"),
      repoId: v.id("githubRepos"),
      settings: v.array(repoConnectorSettingValidator),
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    const repoId = ctx.db.normalizeId("githubRepos", args.repoId);
    const [user, repo] = await Promise.all([
      userAuth.getUserByClerkId(ctx, args.clerkUserId),
      repoId ? ctx.db.get(repoId) : null,
    ]);
    if (!user || !repo) return null;
    return { userId: user._id, repoId: repo._id, settings: repo.connectors ?? [] };
  },
});
