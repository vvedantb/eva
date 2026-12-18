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

export function usePerAppRows<Row>(query: RepoQuery, key: string, repoIds: readonly RepoId[] | undefined): Row[] | undefined {
  const results: Record<string, Row[] | Error | undefined> = useQueries(cacheFor(key)(query, key, repoIds ?? []));
  if (repoIds === undefined) return undefined;
  const lists = repoIds.map((repoId) => results[repoId]);
  if (lists.some((list) => list === undefined)) return undefined;
  return lists.flatMap((list) => (list === undefined || list instanceof Error ? [] : list));
}
