import { ConvexError, v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";
import { authQuery } from "./functions";
import { aveSandboxRepoId } from "./_ave/session";

/** The repo whose Vercel project Manager Ave's sandboxes run on. */
export const getAveRepo = authQuery({
  args: {},
  returns: v.union(v.id("githubRepos"), v.null()),
  handler: async (ctx) => (await aveSandboxRepoId(ctx.db)) ?? null,
});

export const assertAdmin = internalQuery({
  args: { userId: v.id("users") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const user = await ctx.db.get(args.userId);
    if (user?.isAdmin !== true) {
      throw new ConvexError("Only Eva admins can pick the Manager Ave repo");
    }
    return null;
  },
});

export const writeAveRepo = internalMutation({
  args: { repoId: v.union(v.id("githubRepos"), v.null()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const aveSandboxRepoId = args.repoId ?? undefined;
    const existing = await ctx.db.query("appSettings").first();
    if (existing) {
      await ctx.db.patch(existing._id, { aveSandboxRepoId });
    } else {
      await ctx.db.insert("appSettings", {
        sandboxAutoStopEnabled: false,
        sandboxAutoStopTime: "22:00",
        sandboxAutoStopTimeZone: "UTC",
        aveSandboxRepoId,
      });
    }
    return null;
  },
});
