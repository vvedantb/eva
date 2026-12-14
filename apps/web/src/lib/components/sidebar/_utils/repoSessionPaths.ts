import { entityPathSegment } from "@/lib/numId";
import { repoHref, toInternalRepoHref } from "@/lib/utils/repoUrl";

/**
 * The only fields these helpers read off a repo row, so callers holding just a
 * repo's identity (and tests) do not have to carry the whole Convex document.
 */
export type RepoPathParts = {
  owner: string;
  name: string;
  rootDirectory?: string;
};

/**
 * A sidebar session row. `linkedFrom` is set only on rows a repo sees through
 * a linked checkout: the session's own (primary) repo owns its URL.
 */
export interface SessionRowRef {
  numId?: number;
  linkedFrom?: RepoPathParts;
}

/**
 * Base path(s) for a repo/app row. Public slash form plus internal `--` form
 * so path matching works against both `publicHref` and `location.pathname`.
 */
export function repoBasePaths(repo: RepoPathParts): string[] {
  const slash = repoHref(repo.owner, repo.name, repo.rootDirectory);
  if (!repo.rootDirectory) return [slash];
  const leaf = repo.rootDirectory.split("/").pop();
  if (!leaf) return [slash];
  const internal = `/${repo.owner}/${repo.name}--${leaf}`;
  return slash === internal ? [slash] : [slash, internal];
}

/** Sessions index URL for an app (`.../sessions` composer landing). */
export function repoSessionsIndexPath(repo: RepoPathParts): string {
  return `${repoHref(repo.owner, repo.name, repo.rootDirectory)}/sessions`;
}

/** Whether `pathname` is under this repo/app (any sub-page). */
export function repoMatchesPath(repo: RepoPathParts, pathname: string): boolean {
  return repoSubPathMatches(repo, pathname, "");
}

/** Whether `pathname` is at or under `subPath` (`/docs/3`) in this repo/app. */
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

/**
 * Whether `pathname` is this session under the app. Checks slash + `--`
 * bases - `location.pathname` is the router-internal form.
 */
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

/**
 * Router href for a session row, or the app's sessions index when the row has
 * no numId yet. The single place a row's destination is decided - linked-in
 * rows resolve under their primary repo, not the sidebar they appear in.
 */
export function sessionHrefForRow(
  repo: RepoPathParts,
  session: SessionRowRef,
): string {
  const owning = sessionRowRepo(repo, session);
  const base = `${repoHref(owning.owner, owning.name, owning.rootDirectory)}/sessions`;
  const segment = entityPathSegment(session);
  return toInternalRepoHref(segment ? `${base}/${segment}` : base);
}

/**
 * Whether `pathname` is this row's session, under the same repo
 * {@link sessionHrefForRow} links to.
 */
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
