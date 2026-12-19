"use node";

import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import { authAction } from "./functions";
import { tryResolveSandboxCredentials } from "./envVarResolver";

/**
 * Picks the repo Manager Ave's sandboxes run on, or clears it. Admins only.
 * The repo must resolve Vercel sandbox credentials, so Ave can boot.
 */
export const setAveRepo = authAction({
  args: { repoId: v.union(v.id("githubRepos"), v.null()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    await ctx.runQuery(internal.aveSettings.assertAdmin, {
      userId: ctx.userId,
    });
    if (args.repoId !== null) {
      const credentials = await tryResolveSandboxCredentials(ctx, args.repoId);
      if (!credentials.ok) throw new ConvexError(credentials.error);
    }
    await ctx.runMutation(internal.aveSettings.writeAveRepo, {
      repoId: args.repoId,
    });
    return null;
  },
});
