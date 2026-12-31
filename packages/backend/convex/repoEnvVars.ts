import { v } from "convex/values";
import { internalQuery, internalMutation } from "./_generated/server";
import { authQuery, authMutation, getRepoWithAccess } from "./functions";
import {
  findRepoEnvVarDoc,
  maskEnvVarEntries,
  removeEnvVarEntry,
  syncProviderVars,
  sandboxEligibleEnvVars,
  seedOnlyEnvVars,
  toggleEnvVarSandboxExclude,
  upsertEnvVarEntry,
} from "./_envVars/documentStore";
import {
  envVarEntryValidator,
  maskedEnvVarEntryValidator,
} from "./_validators/shapes";
import { rejectSandboxCaller } from "./_auth/sandboxIdentity";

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
    const vars = upsertEnvVarEntry(doc?.vars ?? [], newEntry);
    const update = { vars, updatedAt: Date.now() };
    if (doc) await ctx.db.patch(doc._id, update);
    else await ctx.db.insert("repoEnvVars", { repoId: args.repoId, ...update });
    await syncProviderVars(ctx.db, args.repoId, vars);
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
    await syncProviderVars(ctx.db, args.repoId, vars);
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
