import type { GenericDatabaseReader } from "convex/server";
import type { DataModel, Doc, Id } from "../_generated/dataModel";
import { userCanAccessRepo } from "../functions";
import { findReposByOwnerAndName, gatherAccessibleRepos } from "./helpers";

export type ReadableSiblingRepo = {
  owner: string;
  name: string;
  installationId: number;
  githubId: number | undefined;
};

function repoKey(repo: { owner: string; name: string }): string {
  return `${repo.owner.toLowerCase()}/${repo.name.toLowerCase()}`;
}

export function isSameGitHubRepo(
  a: { owner: string; name: string },
  b: { owner: string; name: string },
): boolean {
  return repoKey(a) === repoKey(b);
}

async function collectGroupRows(
  db: GenericDatabaseReader<DataModel>,
  rows: Array<Doc<"githubRepos">>,
): Promise<Array<Doc<"githubRepos">>> {
  const byId = new Map<string, Doc<"githubRepos">>();
  const pairs = new Map<string, { owner: string; name: string }>();
  for (const row of rows) {
    byId.set(String(row._id), row);
    pairs.set(`${row.owner}/${row.name}`, { owner: row.owner, name: row.name });
  }
  const siblingGroups = await Promise.all(
    [...pairs.values()].map((pair) => findReposByOwnerAndName(db, pair)),
  );
  for (const sibling of siblingGroups.flat()) {
    byId.set(String(sibling._id), sibling);
  }
  return [...byId.values()];
}

export async function listReadableSiblingRepos(
  db: GenericDatabaseReader<DataModel>,
  userId: Id<"users">,
  homeRepoId: Id<"githubRepos">,
): Promise<ReadableSiblingRepo[]> {
  const [homeRepo, candidates] = await Promise.all([
    db.get(homeRepoId),
    gatherAccessibleRepos(db, userId, true),
  ]);
  const canAccess = await Promise.all(
    candidates.map((repo) => userCanAccessRepo(db, repo, userId)),
  );

  const groups = new Map<string, Array<Doc<"githubRepos">>>();
  candidates.forEach((repo, i) => {
    if (!canAccess[i]) return;
    if (homeRepo && isSameGitHubRepo(repo, homeRepo)) return;
    const key = repoKey(repo);
    const existing = groups.get(key);
    if (existing) existing.push(repo);
    else groups.set(key, [repo]);
  });

  const groupList = [...groups.values()];
  const groupRowsList = await Promise.all(
    groupList.map((accessibleRows) => collectGroupRows(db, accessibleRows)),
  );
  const readable: ReadableSiblingRepo[] = [];
  for (const [i, accessibleRows] of groupList.entries()) {
    const groupRows = groupRowsList[i];
    if (groupRows.some((row) => row.sandboxReadExcluded === true)) continue;
    const representative = accessibleRows.find(
      (row) => row.hidden !== true && row.connected !== false,
    );
    if (!representative) continue;
    readable.push({
      owner: representative.owner,
      name: representative.name,
      installationId: representative.installationId,
      githubId: representative.githubId,
    });
  }

  return readable.sort((a, b) => repoKey(a).localeCompare(repoKey(b)));
}

export async function resolveSiblingReadAccess(
  db: GenericDatabaseReader<DataModel>,
  userId: Id<"users">,
  homeRepoId: Id<"githubRepos">,
  owner: string,
  name: string,
): Promise<ReadableSiblingRepo | null> {
  const readable = await listReadableSiblingRepos(db, userId, homeRepoId);
  return (
    readable.find((repo) => isSameGitHubRepo(repo, { owner, name })) ?? null
  );
}
