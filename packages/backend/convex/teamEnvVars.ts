import { v } from "convex/values";
import { internalQuery, internalMutation } from "./_generated/server";
import { authQuery, authMutation, hasTeamAccess } from "./functions";
import {
  findTeamEnvVarDoc,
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
  args: { teamId: v.id("teams") },
  returns: v.array(maskedEnvVarEntryValidator),
  handler: async (ctx, args) => {
    if (!(await hasTeamAccess(ctx.db, args.teamId, ctx.userId))) return [];

    const doc = await findTeamEnvVarDoc(ctx.db, args.teamId);

    if (!doc) return [];
    return maskEnvVarEntries(doc.vars);
  },
});

export const getAllInternal = internalQuery({
  args: { teamId: v.id("teams") },
  returns: v.array(envVarEntryValidator),
  handler: async (ctx, args) => {
    const doc = await findTeamEnvVarDoc(ctx.db, args.teamId);
    if (!doc) return [];
    return doc.vars;
  },
});

export const getForSeed = internalQuery({
  args: { teamId: v.id("teams") },
  returns: v.array(v.object({ key: v.string(), value: v.string() })),
  handler: async (ctx, args) => {
    const doc = await ctx.db
      .query("teamEnvVars")
      .withIndex("by_team", (q) => q.eq("teamId", args.teamId))
      .first();
    if (!doc) return [];
    return seedOnlyEnvVars(doc.vars);
  },
});

export const getForSandbox = internalQuery({
  args: { teamId: v.id("teams") },
  returns: v.array(v.object({ key: v.string(), value: v.string() })),
  handler: async (ctx, args) => {
    const doc = await findTeamEnvVarDoc(ctx.db, args.teamId);
    if (!doc) return [];
    return sandboxEligibleEnvVars(doc.vars);
  },
});

export const upsertVarInternal = internalMutation({
  args: {
    teamId: v.id("teams"),
    key: v.string(),
    value: v.string(),
    sandboxExclude: v.optional(v.boolean()),
    seedOnly: v.optional(v.boolean()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const doc = await findTeamEnvVarDoc(ctx.db, args.teamId);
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
    else await ctx.db.insert("teamEnvVars", { teamId: args.teamId, ...update });
    await syncProviderVars(ctx.db, args.teamId, vars);
    return null;
  },
});

export const removeVar = authMutation({
  args: {
    teamId: v.id("teams"),
    key: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    await rejectSandboxCaller(ctx);
    if (!(await hasTeamAccess(ctx.db, args.teamId, ctx.userId))) {
      throw new Error("Not a team member");
    }

    const doc = await findTeamEnvVarDoc(ctx.db, args.teamId);

    if (!doc) return null;

    const vars = removeEnvVarEntry(doc.vars, args.key);
    await ctx.db.patch(doc._id, { vars, updatedAt: Date.now() });
    await syncProviderVars(ctx.db, args.teamId, vars);
    return null;
  },
});

export const toggleSandboxExclude = authMutation({
  args: {
    teamId: v.id("teams"),
    key: v.string(),
    sandboxExclude: v.boolean(),
    seedOnly: v.optional(v.boolean()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    await rejectSandboxCaller(ctx);
    if (!(await hasTeamAccess(ctx.db, args.teamId, ctx.userId))) {
      throw new Error("Not a team member");
    }

    const doc = await findTeamEnvVarDoc(ctx.db, args.teamId);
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
