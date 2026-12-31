"use node";

import { v } from "convex/values";
import { action } from "./_generated/server";
import { internal } from "./_generated/api";
import { encryptValue } from "./encryption";
import { decryptStoredEntry } from "./_envVars/encryptedEntries";
import { getActionRepoWithAccess } from "./functions";
import { rejectSandboxCaller } from "./_auth/sandboxIdentity";

export const revealValue = action({
  args: {
    repoId: v.id("githubRepos"),
    key: v.string(),
  },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, args) => {
    await rejectSandboxCaller(ctx);
    await getActionRepoWithAccess(ctx, args.repoId);
    const vars: Array<{ key: string; value: string }> = await ctx.runQuery(
      internal.repoEnvVars.getAllInternal,
      { repoId: args.repoId },
    );
    return await decryptStoredEntry(vars, args.key);
  },
});

export const upsertVar = action({
  args: {
    repoId: v.id("githubRepos"),
    key: v.string(),
    value: v.string(),
    sandboxExclude: v.optional(v.boolean()),
    seedOnly: v.optional(v.boolean()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    await rejectSandboxCaller(ctx);
    await getActionRepoWithAccess(ctx, args.repoId);
    const stored = await encryptValue(args.value);
    await ctx.runMutation(internal.repoEnvVars.upsertVarInternal, {
      repoId: args.repoId,
      key: args.key,
      value: stored,
      sandboxExclude: args.sandboxExclude,
      seedOnly: args.seedOnly,
    });
    return null;
  },
});
