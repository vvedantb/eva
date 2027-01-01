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

export { repoBasePath } from "@eva/shared";

export {
  pickDefaultVisibleAppRepo,
  pickSandboxRepoId,
  pickSnapshotCredentialRepoId,
  type AppRepoPickFields,
} from "./sandboxRepoPick";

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

export async function resolveCodebaseDocsRepoId(
  db: GenericDatabaseReader<DataModel>,
  repoId: Id<"githubRepos">,
): Promise<Id<"githubRepos">> {
  return docsRepoIdFromSiblings(repoId, await findSiblingRepos(db, repoId));
}

export function docsRepoIdFromSiblings(
  repoId: Id<"githubRepos">,
  siblings: readonly Doc<"githubRepos">[],
): Id<"githubRepos"> {
  if (siblings.length === 0) return repoId;

  const root = siblings.find((repo) => repo.rootDirectory === undefined);
  if (root) return root._id;

  const connected = siblings.find((repo) => repo.connectedBy !== undefined);
  if (connected) return connected._id;

  return repoId;
}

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

export function isSameTeamSibling(a: SiblingScope, b: SiblingScope): boolean {
  if (a.teamId !== undefined || b.teamId !== undefined) {
    return a.teamId === b.teamId;
  }
  return a.connectedBy !== undefined && a.connectedBy === b.connectedBy;
}

export async function findSiblingsOf(
  db: GenericDatabaseReader<DataModel>,
  repo: Doc<"githubRepos">,
): Promise<Array<Doc<"githubRepos">>> {
  const rows = await findReposByOwnerAndName(db, repo);
  return rows.filter(
    (row) => row._id === repo._id || isSameTeamSibling(repo, row),
  );
}

export async function findSiblingRepos(
  db: GenericDatabaseReader<DataModel>,
  repoId: Id<"githubRepos">,
): Promise<Array<Doc<"githubRepos">>> {
  const repo = await db.get(repoId);
  if (!repo) return [];
  return await findSiblingsOf(db, repo);
}

export async function findAllSiblingRepoIds(
  db: GenericDatabaseReader<DataModel>,
  repoId: Id<"githubRepos">,
): Promise<Array<Id<"githubRepos">>> {
  const siblings = await findSiblingRepos(db, repoId);
  if (siblings.length === 0) return [repoId];
  return siblings.map((s) => s._id);
}

/** The apps that a user can open. Their computers are not apps: see `gatherAppsAndComputers`. */
export async function gatherAccessibleRepos(
  db: GenericDatabaseReader<DataModel>,
  userId: Id<"users">,
  includeHidden: boolean,
  scope?: Doc<"inboxScopes"> | null,
): Promise<Array<Doc<"githubRepos">>> {
  const rows = await gatherAppsAndComputers(db, userId, includeHidden, scope);
  return rows.filter(({ computerId }) => computerId === undefined);
}

/** Everything that a user's chats can belong to: their apps, and their computers. */
export async function gatherAppsAndComputers(
  db: GenericDatabaseReader<DataModel>,
  userId: Id<"users">,
  includeHidden: boolean,
  scope?: Doc<"inboxScopes"> | null,
): Promise<Array<Doc<"githubRepos">>> {
  if (!includeHidden && scope?.userId === userId) {
    const repos = await Promise.all(scope.repoIds.map(id => db.get(id)));
    return repos.filter((repo): repo is Doc<"githubRepos"> => repo !== null && !repo.hidden);
  }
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
              .withIndex("by_team_hidden", (q) => {
                const team = q.eq("teamId", m.teamId);
                return includeHidden ? team : team.lt("hidden", true);
              })
              .paginate({ cursor, numItems: READ_PAGE_SIZE }),
          ),
        ),
      ),
    ),
    readAllPages((cursor) =>
      pagedReader(db)
        .query("githubRepos")
        .withIndex("by_connector_hidden", (q) => {
          const owner = q.eq("connectedBy", userId);
          return includeHidden ? owner : owner.lt("hidden", true);
        })
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    ),
  ]);

  const seen = new Set<string>();
  const repos: Array<Doc<"githubRepos">> = [];
  for (const repo of [...connectedRepos, ...teamRepoResults.flat()]) {
    if (seen.has(String(repo._id))) continue;
    seen.add(String(repo._id));
    repos.push(repo);
  }
  return repos;
}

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

export const githubRepoValidator = v.object({
  _id: v.id("githubRepos"),
  _creationTime: v.number(),
  ...githubRepoFields,
});

export const githubRepoWithLogoValidator = v.object({
  _id: v.id("githubRepos"),
  _creationTime: v.number(),
  ...githubRepoFields,
  logoUrl: v.optional(v.union(v.string(), v.null())),
});
