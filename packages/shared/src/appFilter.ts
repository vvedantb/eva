import { useQueries } from "convex-helpers/react/cache/hooks";
import type { FunctionReference } from "convex/server";
import type { Id } from "@eva/backend";
import { perRepoQueryCache } from "./sessionList";

/** The app filter's "every app" value (web `useAppFilter`, phone `useAppFilter`). */
export const ALL_APPS = "all";

/**
 * The app filter shared by every cross-app list (Projects, Quick Tasks, Today):
 * `value` is an app id or `ALL_APPS`. An id that is no longer an app reads as
 * every app. `apps` is the one picked, or all of them.
 */
export function resolveAppFilter<Repo extends { _id: Id<"githubRepos"> }>(repos: readonly Repo[] | undefined, value: string) {
  const selected = repos?.find((repo) => repo._id === value);
  return {
    value: selected ? selected._id : ALL_APPS,
    selected,
    apps: repos === undefined ? undefined : selected ? [selected] : [...repos],
  };
}

type RepoId = Id<"githubRepos">;
type RepoQuery = FunctionReference<"query", "public", { repoId: RepoId }>;
type QueryCache = ReturnType<typeof perRepoQueryCache<RepoQuery, RepoId>>;

const caches = new Map<string, QueryCache>();

function cacheFor(key: string): QueryCache {
  const existing = caches.get(key);
  if (existing) return existing;
  const created = perRepoQueryCache<RepoQuery, RepoId>();
  caches.set(key, created);
  return created;
}

/**
 * Runs a `{ repoId }` list query for every app and joins the rows, or
 * undefined until each app has loaded. Cross-app lists (Projects, Quick
 * Tasks) use it so one app and "All apps" share a code path.
 */
export function usePerAppRows<Row>(query: RepoQuery, key: string, repoIds: readonly RepoId[] | undefined): Row[] | undefined {
  const results: Record<string, Row[] | Error | undefined> = useQueries(cacheFor(key)(query, key, repoIds ?? []));
  if (repoIds === undefined) return undefined;
  const lists = repoIds.map((repoId) => results[repoId]);
  if (lists.some((list) => list === undefined)) return undefined;
  return lists.flatMap((list) => (list === undefined || list instanceof Error ? [] : list));
}
