import { v } from "convex/values";
import type { GenericDatabaseReader } from "convex/server";
import type { DataModel, Doc, Id } from "../_generated/dataModel";
import { githubRepoFields } from "../validators";
import { hasRepoAccess } from "../functions";
import { READ_PAGE_SIZE, pagedReader, readAllPages } from "../_shared/readLimits";
import {
  pickDefaultVisibleAppRepo,
  pickSandboxRepoId,
} from "./sandboxRepoPick";

/** Frontend path prefix for a githubRepos row (monorepo apps use `name/app`). */
export { repoBasePath } from "@eva/shared";

export {
  pickDefaultVisibleAppRepo,
  pickSandboxRepoId,
  pickSnapshotCredentialRepoId,
  type AppRepoPickFields,
} from "./sandboxRepoPick";

/** Resolves a repo ID to its parent repo ID if it is a sub-app, otherwise returns itself. */
export async function resolveCanonicalRepoId(
  db: GenericDatabaseReader<DataModel>,
  repoId: Id<"githubRepos">,
): Promise<Id<"githubRepos">> {
  const repo = await db.get(repoId);
  if (!repo) return repoId;
  if (repo.parentRepoId) {
    const parent = await db.get(repo.parentRepoId);
    if (parent) return parent._id;
  }
  return repoId;
}

/** Stable repo id for codebase-wide docs (PR recaps). Prefers root row, else first connected sibling. */
export async function resolveCodebaseDocsRepoId(
  db: GenericDatabaseReader<DataModel>,
  repoId: Id<"githubRepos">,
): Promise<Id<"githubRepos">> {
  const siblings = await findSiblingRepos(db, repoId);
  if (siblings.length === 0) return repoId;

  const root = siblings.find((repo) => repo.rootDirectory === undefined);
  if (root) return root._id;

  const connected = siblings.find((repo) => repo.connectedBy !== undefined);
  if (connected) return connected._id;

  return repoId;
}

/** True when the user can access any sibling row of the codebase (same team). */
export async function hasCodebaseRepoAccess(
  db: GenericDatabaseReader<DataModel>,
  repoId: Id<"githubRepos">,
  userId: Id<"users">,
): Promise<boolean> {
  const siblingIds = await findAllSiblingRepoIds(db, repoId);
  for (const siblingId of siblingIds) {
    if (await hasRepoAccess(db, siblingId, userId)) return true;
  }
  return false;
}

/**
 * The repo row a web path names: `/owner/name` is the root (or the default
 * visible app), `/owner/name/app` is that monorepo app. No access check.
 */
export async function findRepoByPath(
  db: GenericDatabaseReader<DataModel>,
  path: { owner: string; name: string; appName?: string },
): Promise<Doc<"githubRepos"> | null> {
  const candidates = await findReposByOwnerAndName(db, path);
  const repo = path.appName
    ? candidates.find(
        (r) => r.rootDirectory?.split("/").pop() === path.appName,
      )
    : (candidates.find((r) => !r.rootDirectory && r.hidden !== true) ??
      pickDefaultVisibleAppRepo(candidates));
  return repo && repo.hidden !== true ? repo : null;
}

/**
 * Every repo row for one GitHub owner/name, across ALL teams. Only for routing
 * GitHub events and GitHub-wide facts; anything that shares data between rows
 * must use `findSiblingsOf` instead.
 */
export function findReposByOwnerAndName(
  db: GenericDatabaseReader<DataModel>,
  repo: { owner: string; name: string },
): Promise<Array<Doc<"githubRepos">>> {
  return readAllPages((cursor) =>
    pagedReader(db)
      .query("githubRepos")
      .withIndex("by_owner_and_name", (q) =>
        q.eq("owner", repo.owner).eq("name", repo.name),
      )
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
}

type SiblingScope = Pick<Doc<"githubRepos">, "teamId" | "connectedBy">;

/**
 * The one sibling rule: rows of the same owner/name share config, snapshots,
 * docs and settings only inside one team. A row with no team is visible only to
 * its connector, so it only pairs with that connector's other team-less rows.
 */
export function isSameTeamSibling(a: SiblingScope, b: SiblingScope): boolean {
  if (a.teamId !== undefined || b.teamId !== undefined) {
    return a.teamId === b.teamId;
  }
  return a.connectedBy !== undefined && a.connectedBy === b.connectedBy;
}

/** Sibling rows of `repo` (root + monorepo apps in the same team), itself included. */
export async function findSiblingsOf(
  db: GenericDatabaseReader<DataModel>,
  repo: Doc<"githubRepos">,
): Promise<Array<Doc<"githubRepos">>> {
  const rows = await findReposByOwnerAndName(db, repo);
  return rows.filter(
    (row) => row._id === repo._id || isSameTeamSibling(repo, row),
  );
}

/** Sibling rows of a repo id (see `findSiblingsOf`); [] when the repo is gone. */
export async function findSiblingRepos(
  db: GenericDatabaseReader<DataModel>,
  repoId: Id<"githubRepos">,
): Promise<Array<Doc<"githubRepos">>> {
  const repo = await db.get(repoId);
  if (!repo) return [];
  return await findSiblingsOf(db, repo);
}

/** Sibling repo ids (see `findSiblingsOf`), or just `repoId` when it is gone. */
export async function findAllSiblingRepoIds(
  db: GenericDatabaseReader<DataModel>,
  repoId: Id<"githubRepos">,
): Promise<Array<Id<"githubRepos">>> {
  const siblings = await findSiblingRepos(db, repoId);
  if (siblings.length === 0) return [repoId];
  return siblings.map((s) => s._id);
}

/**
 * All repos the user can access (connected + team), de-duplicated.
 * Shared by list queries and cross-repo spotlight search.
 */
export async function gatherAccessibleRepos(
  db: GenericDatabaseReader<DataModel>,
  userId: Id<"users">,
  includeHidden: boolean,
): Promise<Array<Doc<"githubRepos">>> {
  const [teamRepoResults, connectedRepos] = await Promise.all([
    readAllPages((cursor) =>
      pagedReader(db)
        .query("teamMembers")
        .withIndex("by_user", (q) => q.eq("userId", userId))
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    ).then((memberships) =>
      Promise.all(
        memberships.map((m) =>
          readAllPages((cursor) =>
            pagedReader(db)
              .query("githubRepos")
              .withIndex("by_team", (q) => q.eq("teamId", m.teamId))
              .paginate({ cursor, numItems: READ_PAGE_SIZE }),
          ),
        ),
      ),
    ),
    readAllPages((cursor) =>
      pagedReader(db)
        .query("githubRepos")
        .withIndex("by_connected_by", (q) => q.eq("connectedBy", userId))
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    ),
  ]);

  const seen = new Set<string>();
  const repos: Array<Doc<"githubRepos">> = [];
  for (const repo of [...connectedRepos, ...teamRepoResults.flat()]) {
    if (seen.has(String(repo._id))) continue;
    seen.add(String(repo._id));
    if (!includeHidden && repo.hidden === true) continue;
    repos.push(repo);
  }
  return repos;
}

/** Custom label when set; otherwise leaf folder or GitHub name. */
export function repoDisplayLabel(repo: {
  label?: string;
  name: string;
  rootDirectory?: string;
}): string {
  const custom = repo.label?.trim();
  if (custom) return custom;
  if (repo.rootDirectory) {
    const leaf = repo.rootDirectory.split("/").pop();
    if (leaf) return leaf;
  }
  return repo.name;
}

/**
 * Picks which githubRepos row to use for sandbox credentials.
 * Shared automations and PR recaps often run against the monorepo root, which
 * has no VERCEL_PROJECT_ID — credentials live on app rows.
 */
export async function resolveSandboxRepoId(
  db: GenericDatabaseReader<DataModel>,
  workflowRepoId: Id<"githubRepos">,
  siblings?: Array<Doc<"githubRepos">>,
): Promise<Id<"githubRepos">> {
  const siblingRepos = siblings ?? (await findSiblingRepos(db, workflowRepoId));
  return pickSandboxRepoId(workflowRepoId, siblingRepos, async (repoId) => {
    const envDoc = await db
      .query("repoEnvVars")
      .withIndex("by_repo", (q) => q.eq("repoId", repoId))
      .first();
    return (
      envDoc?.vars.some((entry) => entry.key === "VERCEL_PROJECT_ID") === true
    );
  });
}

/** Validator for the full githubRepos document shape including system fields. */
export const githubRepoValidator = v.object({
  _id: v.id("githubRepos"),
  _creationTime: v.number(),
  ...githubRepoFields,
});

/**
 * Repo document plus a resolved `logoUrl` (from `logoStorageId`) for the list
 * views that render the logo. Only `list`/`listByTeam` pay the storage lookup;
 * the plain `githubRepoValidator` stays cheap for every other query.
 */
export const githubRepoWithLogoValidator = v.object({
  _id: v.id("githubRepos"),
  _creationTime: v.number(),
  ...githubRepoFields,
  logoUrl: v.optional(v.union(v.string(), v.null())),
});
