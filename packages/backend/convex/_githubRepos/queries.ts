import { requiredEnv } from "@vvedantb/server";
import { v, type Infer } from "convex/values";
import type { StorageReader } from "convex/server";
import type { Doc, Id } from "../_generated/dataModel";
import { internalQuery } from "../_generated/server";
import { authQuery, hasTeamAccess, scopedListQuery, userCanAccessRepo } from "../functions";
import {
  findReposByOwnerAndName,
  findSiblingRepos,
  findSiblingsOf,
  gatherAccessibleRepos,
  gatherAppsAndComputers,
  githubRepoValidator,
  githubRepoWithLogoValidator,
  findRepoByPath,
} from "./helpers";
import {
  getAIProviderAvailability,
  PROVIDER_PRIMARY_AUTH_KEY,
} from "../validators";
import { githubRepoFields } from "../_validators/tableFields";
import { findRepoEnvVarDoc, findTeamEnvVarDoc, isSandboxProviderKey } from "../_envVars/documentStore";
import { VERCEL_KEYS } from "../_envVars/vercelCredentials";
import { teamForKeys } from "./teamForKeys";
import { resolveLogoUrl } from "./logo";
import { activeStandaloneSessions } from "../_sessions/owner";
import { listTeammateUserIds } from "../_userProviderAccounts/sharing";
import {
  LIST_LIMIT,
  READ_PAGE_SIZE,
  SMALL_SET_LIMIT,
  pagedReader,
  readAllPages,
} from "../_shared/readLimits";

async function attachLogoUrls(
  storage: StorageReader,
  repos: Array<Doc<"githubRepos">>,
): Promise<Array<Doc<"githubRepos"> & { logoUrl?: string | null }>> {
  return await Promise.all(
    repos.map(async (repo) => ({
      ...repo,
      logoUrl: await resolveLogoUrl(storage, repo),
    })),
  );
}

export const list = authQuery({
  args: {
    includeHidden: v.optional(v.boolean()),
  },
  returns: v.array(githubRepoWithLogoValidator),
  handler: async (ctx, args) => {
    const repos = await gatherAccessibleRepos(
      ctx.db,
      ctx.userId,
      args.includeHidden === true,
    );
    return await attachLogoUrls(ctx.storage, repos);
  },
});

/** `list`, and the user's own computers, for everything that shows or starts chats. */
export const listWithComputers = authQuery({
  args: {},
  returns: v.array(githubRepoWithLogoValidator),
  handler: async (ctx) =>
    await attachLogoUrls(ctx.storage, await gatherAppsAndComputers(ctx.db, ctx.userId, false)),
});

export const listActiveSessionStarters = scopedListQuery({
  args: {},
  returns: v.array(
    v.object({
      userId: v.id("users"),
      createdBy: v.optional(v.id("users")),
    }),
  ),
  handler: async (ctx) => {
    const repoIds = ctx.person && ctx.scope
      ? ctx.scope.repoIds
      : (await gatherAppsAndComputers(ctx.db, ctx.userId, false)).map(repo => repo._id);
    const perRepo = await Promise.all(
      repoIds.map(async repoId => {
        const sessions = await activeStandaloneSessions(ctx.db, repoId).take(64);
        return sessions.map(({ userId, createdBy }) => ({ userId, createdBy }));
      }),
    );
    return perRepo.flat();
  },
});

export const getLogoUrl = authQuery({
  args: { repoId: v.id("githubRepos") },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, args) => {
    const repo = await ctx.db.get(args.repoId);
    if (!repo) return null;
    if (!(await userCanAccessRepo(ctx.db, repo, ctx.userId))) return null;
    return await resolveLogoUrl(ctx.storage, repo);
  },
});

export const get = authQuery({
  args: { id: v.id("githubRepos") },
  returns: v.union(githubRepoValidator, v.null()),
  handler: async (ctx, args) => {
    const repo = await ctx.db.get(args.id);
    if (!repo) return null;
    if (repo.hidden === true) return null;
    return (await userCanAccessRepo(ctx.db, repo, ctx.userId)) ? repo : null;
  },
});

export const getByIdString = authQuery({
  args: { repoId: v.string() },
  returns: v.union(githubRepoValidator, v.null()),
  handler: async (ctx, args) => {
    const id = ctx.db.normalizeId("githubRepos", args.repoId);
    if (!id) return null;

    const repo = await ctx.db.get(id);
    if (!repo) return null;
    if (repo.hidden === true) return null;
    return (await userCanAccessRepo(ctx.db, repo, ctx.userId)) ? repo : null;
  },
});

export const getProviderAvailability = authQuery({
  args: { repoId: v.id("githubRepos") },
  returns: v.object({
    claude: v.boolean(),
    codex: v.boolean(),
    opencode: v.boolean(),
    cursor: v.boolean(),
  }),
  handler: async (ctx, args) => {
    const unavailable = {
      claude: false,
      codex: false,
      opencode: false,
      cursor: false,
    };
    const repo = await ctx.db.get(args.repoId);
    if (!repo) {
      return unavailable;
    }

    if (!(await userCanAccessRepo(ctx.db, repo, ctx.userId))) {
      return unavailable;
    }

    const [repoEnvDoc, teamEnvDoc, accounts, shared] = await Promise.all([
      findRepoEnvVarDoc(ctx.db, args.repoId),
      teamForKeys(ctx.db, repo).then((teamId) =>
        teamId === undefined ? null : findTeamEnvVarDoc(ctx.db, teamId),
      ),
      ctx.db.query("userProviderAccounts")
        .withIndex("by_user", q => q.eq("userId", ctx.userId))
        .take(SMALL_SET_LIMIT),
      listTeammateUserIds(ctx.db, ctx.userId).then(ids => Promise.all(
        ids.map(id => ctx.db.query("userProviderAccounts")
          .withIndex("by_user_shared", q => q.eq("userId", id).eq("shared", true))
          .take(SMALL_SET_LIMIT)),
      )),
    ]);
    const keys = new Set<string>();
    for (const entry of teamEnvDoc?.vars ?? []) keys.add(entry.key);
    for (const entry of repoEnvDoc?.vars ?? []) keys.add(entry.key);
    for (const account of [...accounts, ...shared.flat()]) {
      keys.add(PROVIDER_PRIMARY_AUTH_KEY[account.provider]);
    }
    return getAIProviderAvailability(keys);
  },
});

export const getByOwnerAndName = authQuery({
  args: {
    owner: v.string(),
    name: v.string(),
    appName: v.optional(v.string()),
  },
  returns: v.union(githubRepoValidator, v.null()),
  handler: async (ctx, args) => {
    const repo = await findRepoByPath(ctx.db, args);
    if (!repo) return null;
    return (await userCanAccessRepo(ctx.db, repo, ctx.userId)) ? repo : null;
  },
});

export const findAccessibleIdByOwnerAndName = authQuery({
  args: { owner: v.string(), name: v.string() },
  returns: v.union(v.id("githubRepos"), v.null()),
  handler: async (ctx, args) => {
    const candidates = await findReposByOwnerAndName(ctx.db, args);
    const access = await Promise.all(
      candidates.map((repo) => userCanAccessRepo(ctx.db, repo, ctx.userId)),
    );
    return candidates.find((_, index) => access[index])?._id ?? null;
  },
});

const sandboxSettingsValidator = v.object({
  sandboxSize: githubRepoFields.sandboxSize,
  sandboxProvider: githubRepoFields.sandboxProvider,
  rootDirectory: githubRepoFields.rootDirectory,
  entries: v.array(v.object({ key: v.string(), value: v.string() })),
});

function sandboxSettings(
  repo: Doc<"githubRepos"> | null,
  team: Doc<"teamEnvVars"> | null,
  local: Doc<"repoEnvVars"> | null,
) {
  return {
    sandboxSize: repo?.sandboxSize,
    sandboxProvider: repo?.sandboxProvider,
    rootDirectory: repo?.rootDirectory,
    entries: [...(team?.vars ?? []), ...(local?.vars ?? [])]
      .filter(({ key }) => VERCEL_KEYS.includes(key) || isSandboxProviderKey(key))
      .map(({ key, value }) => ({ key, value })),
  };
}

export const getSandboxSettings = internalQuery({
  args: { repoId: v.id("githubRepos") },
  returns: sandboxSettingsValidator,
  handler: async (ctx, { repoId }) => {
    const [repo, local] = await Promise.all([ctx.db.get(repoId), findRepoEnvVarDoc(ctx.db, repoId)]);
    const teamId = repo && await teamForKeys(ctx.db, repo);
    const team = teamId ? await findTeamEnvVarDoc(ctx.db, teamId) : null;
    return sandboxSettings(repo, team, local);
  },
});

const SWEEP_APPS_PER_PAGE = 5;
const sweepPage = v.object({
  apps: v.array(v.object({ repoId: v.id("githubRepos"), settings: sandboxSettingsValidator })),
  next: v.union(v.string(), v.null()),
});
export type SweepPage = Infer<typeof sweepPage>;

export const visibleSandboxApps = internalQuery({
  args: { cursor: v.union(v.string(), v.null()) },
  returns: sweepPage,
  handler: async (ctx, { cursor }) => {
    const result = await ctx.db.query("githubRepos")
      .withIndex("by_computer_hidden", q => q.eq("computerId", undefined).lt("hidden", true))
      .paginate({ cursor, numItems: SWEEP_APPS_PER_PAGE });
    const teams = new Map<Id<"teams">, ReturnType<typeof findTeamEnvVarDoc>>();
    const apps = await Promise.all(result.page.map(async repo => {
      const { _id: repoId, teamId } = repo;
      if (teamId && !teams.has(teamId)) teams.set(teamId, findTeamEnvVarDoc(ctx.db, teamId));
      const [local, team] = await Promise.all([
        findRepoEnvVarDoc(ctx.db, repoId),
        teamId ? teams.get(teamId) : null,
      ]);
      return { repoId, settings: sandboxSettings(repo, team ?? null, local) };
    }));
    return { apps, next: result.isDone ? null : result.continueCursor };
  },
});

export const getTeamIdForRepo = internalQuery({
  args: { repoId: v.string() },
  returns: v.union(v.id("teams"), v.null()),
  handler: async (ctx, args) => {
    const normalizedId = ctx.db.normalizeId("githubRepos", args.repoId);
    if (!normalizedId) return null;

    const repo = await ctx.db.get(normalizedId);
    if (!repo) return null;

    return (await teamForKeys(ctx.db, repo)) ?? null;
  },
});

export const listByTeam = authQuery({
  args: { teamId: v.id("teams") },
  returns: v.array(githubRepoWithLogoValidator),
  handler: async (ctx, args) => {
    if (!(await hasTeamAccess(ctx.db, args.teamId, ctx.userId))) return [];

    const repos = await ctx.db
      .query("githubRepos")
      .withIndex("by_team", (q) => q.eq("teamId", args.teamId))
      .take(LIST_LIMIT);

    return await attachLogoUrls(
      ctx.storage,
      repos.filter((r) => r.hidden !== true),
    );
  },
});

export const listSiblingRepoIds = internalQuery({
  args: { repoId: v.id("githubRepos") },
  returns: v.array(v.id("githubRepos")),
  handler: async (ctx, args) => {
    const siblings = await findSiblingRepos(ctx.db, args.repoId);
    return siblings.map((repo) => repo._id);
  },
});

export const listSiblingApps = authQuery({
  args: { repoId: v.id("githubRepos") },
  returns: v.array(
    v.object({
      _id: v.id("githubRepos"),
      appName: v.string(),
    }),
  ),
  handler: async (ctx, args) => {
    const repo = await ctx.db.get(args.repoId);
    if (!repo || !(await userCanAccessRepo(ctx.db, repo, ctx.userId))) {
      return [];
    }

    const siblings = await findSiblingsOf(ctx.db, repo);

    return siblings
      .filter((s) => s._id !== args.repoId && s.rootDirectory)
      .map((s) => ({
        _id: s._id,
        appName: s.rootDirectory?.split("/").pop() ?? "",
      }));
  },
});

export const getAppSlug = authQuery({
  args: {},
  returns: v.string(),
  handler: async () => requiredEnv("GITHUB_APP_SLUG"),
});

export const getInternal = internalQuery({
  args: { id: v.id("githubRepos") },
  returns: v.union(githubRepoValidator, v.null()),
  handler: async (ctx, args) => {
    return await ctx.db.get(args.id);
  },
});

export const getAccessibleForAction = authQuery({
  args: { id: v.id("githubRepos") },
  returns: v.union(githubRepoValidator, v.null()),
  handler: async (ctx, args) => {
    const repo = await ctx.db.get(args.id);
    if (!repo) return null;
    return (await userCanAccessRepo(ctx.db, repo, ctx.userId)) ? repo : null;
  },
});

export const getInstallationAccessState = authQuery({
  args: { installationId: v.number() },
  returns: v.union(
    v.literal("unclaimed"),
    v.literal("owner"),
    v.literal("member"),
    v.literal("denied"),
  ),
  handler: async (ctx, args) => {
    const repos = await readAllPages((cursor) =>
      pagedReader(ctx.db)
        .query("githubRepos")
        .withIndex("by_installation", (q) =>
          q.eq("installationId", args.installationId),
        )
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    );
    if (repos.length === 0) return "unclaimed";
    if (repos.some((repo) => repo.connectedBy === ctx.userId)) return "owner";
    for (const repo of repos) {
      if (await userCanAccessRepo(ctx.db, repo, ctx.userId)) return "member";
    }
    return "denied";
  },
});
