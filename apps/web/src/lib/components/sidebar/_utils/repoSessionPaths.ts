import { entityPathSegment } from "@/lib/numId";
import { repoHref, toInternalRepoHref } from "@/lib/utils/repoUrl";

export type RepoPathParts = {
  owner: string;
  name: string;
  rootDirectory?: string;
};

export interface SessionRowRef {
  numId?: number;
  linkedFrom?: RepoPathParts;
}

export function repoBasePaths(repo: RepoPathParts): string[] {
  const slash = repoHref(repo.owner, repo.name, repo.rootDirectory);
  if (!repo.rootDirectory) return [slash];
  const leaf = repo.rootDirectory.split("/").pop();
  if (!leaf) return [slash];
  const internal = `/${repo.owner}/${repo.name}--${leaf}`;
  return slash === internal ? [slash] : [slash, internal];
}

export function repoSessionsIndexPath(repo: RepoPathParts): string {
  return `${repoHref(repo.owner, repo.name, repo.rootDirectory)}/sessions`;
}

export function repoMatchesPath(repo: RepoPathParts, pathname: string): boolean {
  return repoSubPathMatches(repo, pathname, "");
}

export function repoSubPathMatches(
  repo: RepoPathParts,
  pathname: string,
  subPath: string,
): boolean {
  return repoBasePaths(repo).some((base) => {
    const href = `${base}${subPath}`;
    return pathname === href || pathname.startsWith(`${href}/`);
  });
}

export function sessionMatchesPath(
  repo: RepoPathParts,
  pathSegment: string | null | undefined,
  pathname: string,
): boolean {
  if (!pathSegment) return false;
  return repoBasePaths(repo).some((base) => {
    const href = `${base}/sessions/${pathSegment}`;
    return pathname === href || pathname.startsWith(`${href}/`);
  });
}

function sessionRowRepo(
  repo: RepoPathParts,
  session: SessionRowRef,
): RepoPathParts {
  return session.linkedFrom ?? repo;
}

export function sessionHrefForRow(
  repo: RepoPathParts,
  session: SessionRowRef,
): string {
  const owning = sessionRowRepo(repo, session);
  const base = `${repoHref(owning.owner, owning.name, owning.rootDirectory)}/sessions`;
  const segment = entityPathSegment(session);
  return toInternalRepoHref(segment ? `${base}/${segment}` : base);
}

export function sessionRowMatchesPath(
  repo: RepoPathParts,
  session: SessionRowRef,
  pathname: string,
): boolean {
  return sessionMatchesPath(
    sessionRowRepo(repo, session),
    entityPathSegment(session),
    pathname,
  );
}
