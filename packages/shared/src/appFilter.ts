import { useQueries } from "convex-helpers/react/cache/hooks";
import type { FunctionReference } from "convex/server";
import type { Id } from "@eva/backend";
import { perRepoQueryCache } from "./sessionList";

export const ALL_APPS = "all";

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

/** One `query` per app, by app id. `undefined` until every app has loaded; a failed app has no rows. */
export function usePerAppLists<Row>(
  query: RepoQuery,
  key: string,
  repoIds: readonly RepoId[] | undefined,
): Map<RepoId, Row[]> | undefined {
  const results: Record<string, Row[] | Error | undefined> = useQueries(cacheFor(key)(query, key, repoIds ?? []));
  if (repoIds === undefined) return undefined;
  const lists = new Map<RepoId, Row[]>();
  for (const repoId of repoIds) {
    const list = results[repoId];
    if (list === undefined) return undefined;
    lists.set(repoId, list instanceof Error ? [] : list);
  }
  return lists;
}

export function usePerAppRows<Row>(query: RepoQuery, key: string, repoIds: readonly RepoId[] | undefined): Row[] | undefined {
  const lists = usePerAppLists<Row>(query, key, repoIds);
  return lists && [...lists.values()].flat();
}
