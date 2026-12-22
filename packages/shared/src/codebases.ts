import type { FunctionReturnType } from "convex/server";
import type { api, Id } from "@eva/backend";

export type CodebaseRepoRow = FunctionReturnType<
  typeof api.githubRepos.list
>[number];
export type CodebaseGroup = FunctionReturnType<
  typeof api.repoGroups.listMine
>[number];

export function pickableCodebaseRepos<
  Row extends { owner: string; name: string; rootDirectory?: string },
>(repos: readonly Row[], primary: { owner: string; name: string }): Row[] {
  const bySlug = new Map<string, Row>();
  for (const repo of repos) {
    if (repo.owner === primary.owner && repo.name === primary.name) continue;
    const slug = `${repo.owner}/${repo.name}`;
    const existing = bySlug.get(slug);
    if (!existing || (existing.rootDirectory && !repo.rootDirectory)) {
      bySlug.set(slug, repo);
    }
  }
  return [...bySlug.values()];
}

export function isCodebaseLinked(
  repo: { owner: string; name: string },
  linked: readonly { owner: string; name: string }[],
): boolean {
  return linked.some(
    (item) => item.owner === repo.owner && item.name === repo.name,
  );
}

export function toggleLinkedCodebase<
  RepoId extends string,
  Row extends { _id: RepoId; owner: string; name: string },
>(repo: Row, linked: readonly Row[]): RepoId[] {
  if (isCodebaseLinked(repo, linked)) {
    return linked
      .filter((item) => item.owner !== repo.owner || item.name !== repo.name)
      .map((item) => item._id);
  }
  return [...linked.map((item) => item._id), repo._id];
}

export function codebaseNameCollides(
  repo: { name: string },
  primary: { name: string },
  selected: readonly { name: string }[],
): boolean {
  if (repo.name === primary.name) return true;
  return selected.some((s) => s.name === repo.name);
}

export function resolveRepoIds(
  repos: readonly CodebaseRepoRow[],
  ids: readonly string[],
): Id<"githubRepos">[] {
  const byId = new Map(repos.map((repo) => [String(repo._id), repo]));
  const resolved: Id<"githubRepos">[] = [];
  for (const id of ids) {
    const repo = byId.get(id);
    if (repo) resolved.push(repo._id);
  }
  return resolved;
}

export function resolveRepoGroupId(
  groups: readonly CodebaseGroup[],
  id: string,
): Id<"repoGroups"> | null {
  const group = groups.find((g) => String(g._id) === id);
  return group ? group._id : null;
}
