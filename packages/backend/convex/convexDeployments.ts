import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { ActionCtx } from "./_generated/server";
import { internalMutation, internalQuery } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { listConvexDeployments } from "./_connectors/convexApi";
import { withConvexToken } from "./_connectors/convexToken";
import { findConnection } from "./_connectors/tokens";
import {
  convexDeploymentsValidator,
  convexDeploymentValidator,
  convexEnvironmentValidator,
} from "./_validators/tableFields";
import {
  authAction,
  authQuery,
  getRepoWithAccess,
  getTeamMembership,
} from "./functions";

function reachablePicks(
  repo: Doc<"githubRepos">,
  connection: Doc<"connectedAccounts">,
) {
  const { prod, staging } = repo.convexDeployments ?? {};
  const reachable = (deployment: typeof prod) =>
    deployment?.convexTeamId === connection.workspaceId
      ? deployment
      : undefined;
  return { prod: reachable(prod), staging: reachable(staging) };
}

/** An app's picked deployments; null when its team has not connected Convex. */
export const forRepo = authQuery({
  args: { repoId: v.id("githubRepos") },
  returns: v.union(
    v.object({ canManage: v.boolean(), picked: convexDeploymentsValidator }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    const repo = await getRepoWithAccess(ctx.db, args.repoId, ctx.userId);
    if (!repo.teamId) return null;
    const [connection, membership] = await Promise.all([
      findConnection(ctx.db, repo.teamId, "convex"),
      getTeamMembership(ctx.db, repo.teamId, ctx.userId),
    ]);
    if (!connection) return null;
    return {
      canManage: membership?.role === "owner",
      picked: reachablePicks(repo, connection),
    };
  },
});

/** The team that owns the app, when the user is one of its owners. */
export const ownedTeam = internalQuery({
  args: { repoId: v.id("githubRepos"), userId: v.id("users") },
  returns: v.union(v.id("teams"), v.null()),
  handler: async (ctx, args) => {
    const repo = await ctx.db.get(args.repoId);
    if (!repo?.teamId) return null;
    const membership = await getTeamMembership(
      ctx.db,
      repo.teamId,
      args.userId,
    );
    return membership?.role === "owner" ? repo.teamId : null;
  },
});

async function ownerDeployments(
  ctx: ActionCtx,
  args: { repoId: Id<"githubRepos">; userId: Id<"users"> },
) {
  const teamId = await ctx.runQuery(internal.convexDeployments.ownedTeam, args);
  if (!teamId) throw new Error("Only team owners can pick Convex deployments");
  const deployments = await withConvexToken(ctx, teamId, listConvexDeployments);
  if (!deployments) throw new Error("Convex is not connected");
  return deployments;
}

export const listOptions = authAction({
  args: { repoId: v.id("githubRepos") },
  returns: v.array(v.object({ name: v.string(), label: v.string() })),
  handler: async (ctx, args): Promise<{ name: string; label: string }[]> => {
    const deployments = await ownerDeployments(ctx, {
      repoId: args.repoId,
      userId: ctx.userId,
    });
    return deployments.map(({ name, label }) => ({ name, label }));
  },
});

/** Saves the deployment Convex reports under this name, never a URL from the client. */
export const pick = authAction({
  args: {
    repoId: v.id("githubRepos"),
    environment: convexEnvironmentValidator,
    name: v.union(v.string(), v.null()),
  },
  returns: v.null(),
  handler: async (ctx, args): Promise<null> => {
    const deployments = await ownerDeployments(ctx, {
      repoId: args.repoId,
      userId: ctx.userId,
    });
    const deployment =
      deployments.find((candidate) => candidate.name === args.name) ?? null;
    if (args.name !== null && !deployment) {
      throw new Error("Convex deployment not found");
    }
    await ctx.runMutation(internal.convexDeployments.savePick, {
      repoId: args.repoId,
      environment: args.environment,
      deployment,
    });
    return null;
  },
});

export const savePick = internalMutation({
  args: {
    repoId: v.id("githubRepos"),
    environment: convexEnvironmentValidator,
    deployment: v.union(convexDeploymentValidator, v.null()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const repo = await ctx.db.get(args.repoId);
    if (!repo) return null;
    await ctx.db.patch(args.repoId, {
      convexDeployments: {
        ...repo.convexDeployments,
        [args.environment]: args.deployment ?? undefined,
      },
    });
    return null;
  },
});

export const getPicked = internalQuery({
  args: { repoId: v.string(), environment: convexEnvironmentValidator },
  returns: v.union(
    v.object({ teamId: v.id("teams"), deployment: convexDeploymentValidator }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    const repoId = ctx.db.normalizeId("githubRepos", args.repoId);
    const repo = repoId ? await ctx.db.get(repoId) : null;
    if (!repo?.teamId) return null;
    const connection = await findConnection(ctx.db, repo.teamId, "convex");
    if (!connection) return null;
    const deployment = reachablePicks(repo, connection)[args.environment];
    return deployment ? { teamId: repo.teamId, deployment } : null;
  },
});
