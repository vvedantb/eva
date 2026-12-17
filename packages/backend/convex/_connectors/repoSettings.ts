import { v } from "convex/values";
import { internalQuery, type QueryCtx } from "../_generated/server";
import type { Doc } from "../_generated/dataModel";
import { userAuth } from "../_auth/currentUser";
import { appConnectorSettingValidator } from "../validators";
import { appConnectorSettings, type AppConnectorSetting } from "./launchEntry";

/** The repo's effective connector choices: its team's switches plus its own scopes. */
export async function repoConnectorSettings(
  ctx: QueryCtx,
  repo: Doc<"githubRepos">,
): Promise<AppConnectorSetting[]> {
  const team = repo.teamId ? await ctx.db.get(repo.teamId) : null;
  return appConnectorSettings(team?.connectors ?? [], repo.connectors ?? []);
}

/** The repo's connector choices and the team whose connections it may use. */
export const getRepoConnectorSettings = internalQuery({
  args: { repoId: v.id("githubRepos") },
  returns: v.object({
    settings: v.array(appConnectorSettingValidator),
    teamId: v.union(v.id("teams"), v.null()),
  }),
  handler: async (ctx, args) => {
    const repo = await ctx.db.get(args.repoId);
    if (!repo) return { settings: [], teamId: null };
    return {
      settings: await repoConnectorSettings(ctx, repo),
      teamId: repo.teamId ?? null,
    };
  },
});

/** The Eva user and repo behind a sandbox MCP token, for the connector gateway. */
export const getGatewayCaller = internalQuery({
  args: { clerkUserId: v.string(), repoId: v.string() },
  returns: v.union(
    v.object({
      userId: v.id("users"),
      repoId: v.id("githubRepos"),
      teamId: v.union(v.id("teams"), v.null()),
      settings: v.array(appConnectorSettingValidator),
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
    return {
      userId: user._id,
      repoId: repo._id,
      teamId: repo.teamId ?? null,
      settings: await repoConnectorSettings(ctx, repo),
    };
  },
});
