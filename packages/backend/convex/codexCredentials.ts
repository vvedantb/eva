import { v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";
import {
  findRepoEnvVarDoc,
  findTeamEnvVarDoc,
  sandboxEligibleEnvVars,
} from "./_envVars/documentStore";
import { teamForKeys } from "./_githubRepos/teamForKeys";
import { isAccountUsableBy } from "./_userProviderAccounts/sharing";
import { CODEX_AUTH_ENV_KEYS } from "./_validators/aiModels";

const sourceId = v.union(
  v.id("userProviderAccounts"),
  v.id("repoEnvVars"),
  v.id("teamEnvVars"),
);

export const read = internalQuery({
  args: {
    repoId: v.id("githubRepos"),
    accountId: v.optional(v.id("userProviderAccounts")),
    ownerUserId: v.id("users"),
  },
  returns: v.union(
    v.null(),
    v.object({ id: sourceId, key: v.string(), value: v.string() }),
  ),
  handler: async (ctx, args) => {
    if (args.accountId) {
      const account = await ctx.db.get(args.accountId);
      if (
        !account ||
        account.provider !== "codex" ||
        !(await isAccountUsableBy(ctx.db, account, args.ownerUserId))
      )
        throw new Error("Codex account unavailable");
      for (const key of CODEX_AUTH_ENV_KEYS) {
        const entry = account.credentials.find((e) => e.key === key);
        if (entry) return { id: account._id, key, value: entry.value };
      }
      return null;
    }
    const repo = await ctx.db.get(args.repoId);
    const local = await findRepoEnvVarDoc(ctx.db, args.repoId);
    const teamId = repo ? await teamForKeys(ctx.db, repo) : undefined;
    const team = teamId ? await findTeamEnvVarDoc(ctx.db, teamId) : null;
    for (const doc of [local, team]) {
      if (!doc) continue;
      const vars = sandboxEligibleEnvVars(doc.vars);
      for (const key of CODEX_AUTH_ENV_KEYS) {
        const entry = vars.find((e) => e.key === key);
        if (entry) return { id: doc._id, key, value: entry.value };
      }
    }
    return null;
  },
});

export const rotate = internalMutation({
  args: {
    id: sourceId,
    key: v.string(),
    previous: v.string(),
    next: v.string(),
  },
  returns: v.boolean(),
  handler: async (ctx, { id, key, previous, next }) => {
    const doc = await ctx.db.get(id);
    if (!doc || !CODEX_AUTH_ENV_KEYS.includes(key)) return false;
    const entries = "credentials" in doc ? doc.credentials : doc.vars;
    const entry = entries.find((e) => e.key === key);
    if (!entry || entry.value !== previous) return false;
    entry.value = next;
    if ("credentials" in doc)
      await ctx.db.patch(doc._id, {
        credentials: doc.credentials,
        updatedAt: Date.now(),
      });
    else await ctx.db.patch(doc._id, { vars: doc.vars, updatedAt: Date.now() });
    return true;
  },
});
