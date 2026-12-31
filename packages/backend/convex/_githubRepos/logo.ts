import { v } from "convex/values";
import { FALLBACK_GIT_BASE_BRANCH } from "@eva/shared";
import type { StorageReader } from "convex/server";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { internalMutation, internalQuery } from "../_generated/server";
import { internal } from "../_generated/api";
import { authMutation, getRepoWithAccess } from "../functions";
import { LIST_LIMIT } from "../_shared/readLimits";

const ICON_PATHS = [
  "public/favicon.svg",
  "public/favicon.png",
  "public/favicon.ico",
  "public/icon.svg",
  "public/icon.png",
  "app/icon.svg",
  "app/icon.png",
  "app/favicon.ico",
  "src/app/icon.svg",
  "src/app/icon.png",
  "src/app/favicon.ico",
  "static/favicon.svg",
  "static/favicon.png",
  "static/favicon.ico",
  "favicon.svg",
  "favicon.png",
  "favicon.ico",
  "assets/icon.svg",
  "assets/icon.png",
  "assets/favicon.svg",
  "assets/favicon.png",
];

const SUB_APP_DIRECTORIES = ["apps/web", "apps/mobile", "web", "site"];

const ICON_FILE_NAMES = new Set([
  ...ICON_PATHS.map((path) => path.split("/").pop()),
  "index.html",
]);

export const INDEX_HTML = "index.html";

const CONTENT_TYPES: Record<string, string> = {
  svg: "image/svg+xml",
  png: "image/png",
  ico: "image/x-icon",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
};

/** True when a pushed path could change an app's favicon. */
export function isLogoSourcePath(path: string): boolean {
  return ICON_FILE_NAMES.has(path.split("/").pop());
}

export function logoContentType(path: string): string | null {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  return CONTENT_TYPES[ext] ?? null;
}

export function joinPath(root: string | undefined, path: string): string {
  return root ? `${root}/${path}` : path;
}

function declaredIconHrefs(indexHtml: string): string[] {
  const hrefs: string[] = [];
  for (const [tag] of indexHtml.matchAll(/<link\b[^>]*>/gi)) {
    const rel = /\brel\s*=\s*["']([^"']*)["']/i.exec(tag)?.[1] ?? "";
    if (!rel.toLowerCase().split(/\s+/).includes("icon")) continue;
    const href = /\bhref\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1];
    if (href) hrefs.push(href);
  }
  return hrefs;
}

/**
 * Directories to search for an icon, best first: the app's root, the sub-apps
 * under it, then the repo root. `undefined` is the repo root.
 */
export function logoSearchRoots(
  rootDirectory: string | undefined,
): Array<string | undefined> {
  const subApps = SUB_APP_DIRECTORIES.map((directory) =>
    joinPath(rootDirectory, directory),
  );
  return rootDirectory
    ? [rootDirectory, ...subApps, undefined]
    : [undefined, ...subApps];
}

/**
 * Paths to try in one search root, best first: icons its `index.html` declares,
 * then common favicon paths.
 */
export function logoRootCandidatePaths(
  root: string | undefined,
  indexHtml: string | null,
): string[] {
  const declared = (indexHtml ? declaredIconHrefs(indexHtml) : []).flatMap(
    (href) => {
      if (/^([a-z]+:|\/\/)/i.test(href)) return [];
      const clean = href.split(/[?#]/)[0]?.replace(/^\.\//, "") ?? "";
      if (!clean) return [];
      if (!clean.startsWith("/")) return [joinPath(root, clean)];
      const absolute = clean.slice(1);
      return [joinPath(root, `public/${absolute}`), joinPath(root, absolute)];
    },
  );
  const common = ICON_PATHS.map((path) => joinPath(root, path));
  return [...new Set([...declared, ...common])].filter(
    (path) => logoContentType(path) !== null,
  );
}

export async function resolveLogoUrl(
  storage: StorageReader,
  repo: Pick<Doc<"githubRepos">, "logoStorageId"> | null | undefined,
): Promise<string | null> {
  return repo?.logoStorageId ? await storage.getUrl(repo.logoStorageId) : null;
}

export async function scheduleLogoSync(
  ctx: Pick<MutationCtx, "scheduler">,
  repoIds: ReadonlyArray<Id<"githubRepos">>,
): Promise<void> {
  for (const repoId of repoIds) {
    await ctx.scheduler.runAfter(0, internal._githubRepos.logoSync.syncLogo, {
      repoId,
    });
  }
}

export const getLogoSyncTarget = internalQuery({
  args: { repoId: v.id("githubRepos") },
  returns: v.union(
    v.object({
      owner: v.string(),
      name: v.string(),
      installationId: v.number(),
      ref: v.string(),
      rootDirectory: v.optional(v.string()),
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    const repo = await ctx.db.get(args.repoId);
    if (!repo || repo.connected === false) return null;
    return {
      owner: repo.owner,
      name: repo.name,
      installationId: repo.installationId,
      ref: repo.defaultBaseBranch ?? FALLBACK_GIT_BASE_BRANCH,
      rootDirectory: repo.rootDirectory,
    };
  },
});

/**
 * Stores what a sync read at `readAt`. A sync that read earlier than the last
 * applied one is dropped, and unchanged bytes keep the stored file.
 */
export const applyLogo = internalMutation({
  args: {
    repoId: v.id("githubRepos"),
    storageId: v.union(v.id("_storage"), v.null()),
    readAt: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const repo = await ctx.db.get(args.repoId);
    if (!repo || (repo.logoReadAt ?? 0) > args.readAt) {
      if (args.storageId) await ctx.storage.delete(args.storageId);
      return null;
    }
    const previousId = repo.logoStorageId;
    if (previousId && args.storageId) {
      const [previous, next] = await Promise.all([
        ctx.db.system.get(previousId),
        ctx.db.system.get(args.storageId),
      ]);
      if (previous && previous.sha256 === next?.sha256) {
        await ctx.db.patch(args.repoId, { logoReadAt: args.readAt });
        await ctx.storage.delete(args.storageId);
        return null;
      }
    }
    await ctx.db.patch(args.repoId, {
      logoStorageId: args.storageId ?? undefined,
      logoReadAt: args.readAt,
    });
    if (previousId) await ctx.storage.delete(previousId);
    return null;
  },
});

export const refreshLogo = authMutation({
  args: { repoId: v.id("githubRepos") },
  returns: v.null(),
  handler: async (ctx, args) => {
    await getRepoWithAccess(ctx.db, args.repoId, ctx.userId);
    await scheduleLogoSync(ctx, [args.repoId]);
    return null;
  },
});

/**
 * One-off backfill: resync the logo of every connected repo, or of one team's.
 * Spaced out to stay inside GitHub's rate limit.
 */
export const syncAllLogos = internalMutation({
  args: { teamId: v.optional(v.id("teams")) },
  returns: v.object({ scheduled: v.number() }),
  handler: async (ctx, args) => {
    const { teamId } = args;
    const repos = await (
      teamId
        ? ctx.db
            .query("githubRepos")
            .withIndex("by_team", (q) => q.eq("teamId", teamId))
        : ctx.db.query("githubRepos")
    ).take(LIST_LIMIT);
    const targets = repos.filter(
      (repo) => repo.connected !== false && repo.hidden !== true,
    );
    for (const [index, repo] of targets.entries()) {
      await ctx.scheduler.runAfter(
        index * 2000,
        internal._githubRepos.logoSync.syncLogo,
        { repoId: repo._id },
      );
    }
    return { scheduled: targets.length };
  },
});
