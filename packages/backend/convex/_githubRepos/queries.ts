import { requiredEnv } from "@vvedantb/server";
import { v } from "convex/values";
import type { StorageReader } from "convex/server";
import type { Doc } from "../_generated/dataModel";
import { internalQuery } from "../_generated/server";
import { authQuery, hasTeamAccess, userCanAccessRepo } from "../functions";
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
import { findTeamEnvVarDoc } from "../_envVars/documentStore";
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

export const listActiveSessionStarters = authQuery({
  args: {},
  returns: v.array(
    v.object({
      userId: v.id("users"),
      createdBy: v.optional(v.id("users")),
    }),
  ),
  handler: async (ctx) => {
    const repos = await gatherAppsAndComputers(ctx.db, ctx.userId, false);
    const perRepo = await Promise.all(
      repos.map(async (repo) => {
        const sessions = await activeStandaloneSessions(ctx.db, repo._id).take(64);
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

    const [repoEnvDoc, teamEnvDoc] = await Promise.all([
      ctx.db
        .query("repoEnvVars")
        .withIndex("by_repo", (q) => q.eq("repoId", args.repoId))
        .first(),
      teamForKeys(ctx.db, repo).then((teamId) =>
        teamId === undefined ? null : findTeamEnvVarDoc(ctx.db, teamId),
      ),
    ]);

    const keys = new Set<string>();
    for (const entry of teamEnvDoc?.vars ?? []) {
      keys.add(entry.key);
    }
    for (const entry of repoEnvDoc?.vars ?? []) {
      keys.add(entry.key);
    }

    const accounts = await ctx.db
      .query("userProviderAccounts")
      .withIndex("by_user", (q) => q.eq("userId", ctx.userId))
      .take(SMALL_SET_LIMIT);
    for (const account of accounts) {
      keys.add(PROVIDER_PRIMARY_AUTH_KEY[account.provider]);
    }
    for (const teammateId of await listTeammateUserIds(ctx.db, ctx.userId)) {
      const teammateAccounts = await ctx.db
        .query("userProviderAccounts")
        .withIndex("by_user", (q) => q.eq("userId", teammateId))
        .take(SMALL_SET_LIMIT);
      for (const account of teammateAccounts) {
        if (account.shared === true) {
          keys.add(PROVIDER_PRIMARY_AUTH_KEY[account.provider]);
        }
      }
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

export const listGroupedByCodebase = authQuery({
  args: {},
  returns: v.array(
    v.object({
      codebase: v.string(),
      displayName: v.string(),
      isMonorepo: v.boolean(),
      apps: v.array(
        v.object({
          _id: v.id("githubRepos"),
          appName: v.string(),
          rootDirectory: v.union(v.string(), v.null()),
        }),
      ),
    }),
  ),
  handler: async (ctx) => {
    const repos = await gatherAccessibleRepos(ctx.db, ctx.userId, false);

    const codebaseMap = new Map<
      string,
      {
        owner: string;
        name: string;
        apps: Array<{
          _id: (typeof repos)[number]["_id"];
          appName: string;
          rootDirectory: string | null;
        }>;
      }
    >();

    for (const repo of repos) {
      const codebaseKey = `${repo.owner}/${repo.name}`;
      if (!codebaseMap.has(codebaseKey)) {
        codebaseMap.set(codebaseKey, {
          owner: repo.owner,
          name: repo.name,
          apps: [],
        });
      }

      const appName = repo.rootDirectory
        ? (repo.rootDirectory.split("/").pop() ?? repo.name)
        : repo.name;

      codebaseMap.get(codebaseKey)?.apps.push({
        _id: repo._id,
        appName,
        rootDirectory: repo.rootDirectory ?? null,
      });
    }

    const result = Array.from(codebaseMap.entries()).map(
      ([codebase, { name, apps }]) => ({
        codebase,
        displayName: name,
        isMonorepo: apps.length > 1,
        apps: apps.sort((a, b) => {
          if (a.rootDirectory === null) return -1;
          if (b.rootDirectory === null) return 1;
          return a.appName.localeCompare(b.appName);
        }),
      }),
    );

    return result.sort((a, b) => a.displayName.localeCompare(b.displayName));
  },
});
