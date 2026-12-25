import { v } from "convex/values";
import { internalQuery, internalMutation } from "./_generated/server";
import { authQuery, authMutation, getRepoWithAccess } from "./functions";
import {
  findRepoEnvVarDoc,
  maskEnvVarEntries,
  removeEnvVarEntry,
  sandboxEligibleEnvVars,
  seedOnlyEnvVars,
  toggleEnvVarSandboxExclude,
  upsertEnvVarEntry,
} from "./_envVars/documentStore";
import { BOAT_API_KEY_VAR } from "./_envVars/boatCredentials";
import { findAllSiblingRepoIds } from "./_githubRepos/helpers";
import {
  envVarEntryValidator,
  maskedEnvVarEntryValidator,
} from "./_validators/shapes";
import { rejectSandboxCaller } from "./_auth/sandboxIdentity";

/**
 * Whether a Boat API key is set for this codebase (any sibling app repo, or
 * the team). Presence only, never the value: gates the Boat provider option.
 */
export const hasBoatApiKey = authQuery({
  args: { repoId: v.id("githubRepos") },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const repo = await getRepoWithAccess(ctx.db, args.repoId, ctx.userId);
    const hasKey = (vars: ReadonlyArray<{ key: string; value: string }>) =>
      vars.some(
        (entry) => entry.key === BOAT_API_KEY_VAR && entry.value.trim() !== "",
      );
    for (const siblingId of await findAllSiblingRepoIds(ctx.db, args.repoId)) {
      const doc = await findRepoEnvVarDoc(ctx.db, siblingId);
      if (doc && hasKey(doc.vars)) return true;
    }
    if (!repo.teamId) return false;
    const teamId = repo.teamId;
    const teamDoc = await ctx.db
      .query("teamEnvVars")
      .withIndex("by_team", (q) => q.eq("teamId", teamId))
      .first();
    return teamDoc !== null && hasKey(teamDoc.vars);
  },
});

export const list = authQuery({
  args: { repoId: v.id("githubRepos") },
  returns: v.array(maskedEnvVarEntryValidator),
  handler: async (ctx, args) => {
    await getRepoWithAccess(ctx.db, args.repoId, ctx.userId);
    const doc = await findRepoEnvVarDoc(ctx.db, args.repoId);
    if (!doc) return [];
    return maskEnvVarEntries(doc.vars);
  },
});

export const getAllInternal = internalQuery({
  args: { repoId: v.id("githubRepos") },
  returns: v.array(envVarEntryValidator),
  handler: async (ctx, args) => {
    const doc = await findRepoEnvVarDoc(ctx.db, args.repoId);
    if (!doc) return [];
    return doc.vars;
  },
});

export const getForSandbox = internalQuery({
  args: { repoId: v.id("githubRepos") },
  returns: v.array(v.object({ key: v.string(), value: v.string() })),
  handler: async (ctx, args) => {
    const doc = await findRepoEnvVarDoc(ctx.db, args.repoId);
    if (!doc) return [];
    return sandboxEligibleEnvVars(doc.vars);
  },
});

export const getForSeed = internalQuery({
  args: { repoId: v.id("githubRepos") },
  returns: v.array(v.object({ key: v.string(), value: v.string() })),
  handler: async (ctx, args) => {
    const doc = await findRepoEnvVarDoc(ctx.db, args.repoId);
    if (!doc) return [];
    return seedOnlyEnvVars(doc.vars);
  },
});

export const upsertVarInternal = internalMutation({
  args: {
    repoId: v.id("githubRepos"),
    key: v.string(),
    value: v.string(),
    sandboxExclude: v.optional(v.boolean()),
    seedOnly: v.optional(v.boolean()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const doc = await findRepoEnvVarDoc(ctx.db, args.repoId);
    const newEntry = {
      key: args.key,
      value: args.value,
      ...(args.seedOnly === true
        ? { sandboxExclude: true, seedOnly: true }
        : { sandboxExclude: args.sandboxExclude ?? false }),
    };
    if (doc) {
      await ctx.db.patch(doc._id, {
        vars: upsertEnvVarEntry(doc.vars, newEntry),
        updatedAt: Date.now(),
      });
    } else {
      await ctx.db.insert("repoEnvVars", {
        repoId: args.repoId,
        vars: [newEntry],
        updatedAt: Date.now(),
      });
    }
    return null;
  },
});

export const removeVar = authMutation({
  args: {
    repoId: v.id("githubRepos"),
    key: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    await rejectSandboxCaller(ctx);
    await getRepoWithAccess(ctx.db, args.repoId, ctx.userId);
    const doc = await findRepoEnvVarDoc(ctx.db, args.repoId);
    if (!doc) return null;
    const vars = removeEnvVarEntry(doc.vars, args.key);
    await ctx.db.patch(doc._id, { vars, updatedAt: Date.now() });
    return null;
  },
});

export const toggleSandboxExclude = authMutation({
  args: {
    repoId: v.id("githubRepos"),
    key: v.string(),
    sandboxExclude: v.boolean(),
    seedOnly: v.optional(v.boolean()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    await rejectSandboxCaller(ctx);
    await getRepoWithAccess(ctx.db, args.repoId, ctx.userId);
    const doc = await findRepoEnvVarDoc(ctx.db, args.repoId);
    if (!doc) return null;
    const vars = toggleEnvVarSandboxExclude(
      doc.vars,
      args.key,
      args.sandboxExclude,
      args.seedOnly ?? false,
    );
    await ctx.db.patch(doc._id, { vars, updatedAt: Date.now() });
    return null;
  },
});
