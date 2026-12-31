export const APP_SORT_ORDERS = ["updated_at", "created_at", "manual"] as const;
export type AppSortOrder = (typeof APP_SORT_ORDERS)[number];

export const SESSION_SORT_ORDERS = ["updated_at", "created_at"] as const;
export type SessionSortOrder = (typeof SESSION_SORT_ORDERS)[number];

export function sessionActivityAt(session: {
  updatedAt?: number;
  _creationTime: number;
}): number {
  return session.updatedAt ?? session._creationTime;
}

export const APP_SORT_LABELS: Record<AppSortOrder, string> = {
  updated_at: "Recently updated",
  created_at: "Recently created",
  manual: "App order",
};

export const SESSION_SORT_LABELS: Record<SessionSortOrder, string> = {
  updated_at: "Recently updated",
  created_at: "Recently created",
};

export const MIN_SESSION_PREVIEW_COUNT = 2;
export const MAX_SESSION_PREVIEW_COUNT = 10;
export const DEFAULT_SESSION_PREVIEW_COUNT = 3;

export function clampSessionPreviewCount(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_SESSION_PREVIEW_COUNT;
  return Math.min(MAX_SESSION_PREVIEW_COUNT, Math.max(MIN_SESSION_PREVIEW_COUNT, Math.round(value)));
}

function sessionStartedBy<T extends string>(session: { userId: T; createdBy?: T }): T {
  return session.createdBy ?? session.userId;
}

export function filterSessionsStartedBy<T extends { userId: string; createdBy?: string }>(
  sessions: T[] | undefined,
  userId: string | undefined,
): T[] | undefined {
  if (sessions === undefined || userId === undefined) return undefined;
  return sessions.filter((session) => sessionStartedBy(session) === userId);
}

export function sortSessionsForSidebar<
  T extends { updatedAt?: number; _creationTime: number },
>(sessions: readonly T[], order: SessionSortOrder): T[] {
  if (order === "updated_at") {
    return [...sessions].sort(
      (a, b) => sessionActivityAt(b) - sessionActivityAt(a),
    );
  }
  return [...sessions].sort((a, b) => b._creationTime - a._creationTime);
}

export function sortAppsForSidebar<
  T extends { _id: string; _creationTime: number },
>(
  apps: T[],
  order: AppSortOrder,
  latestActivityByAppId: ReadonlyMap<string, number>,
): T[] {
  if (order === "manual") return apps;
  if (order === "created_at") {
    return [...apps].sort((a, b) => b._creationTime - a._creationTime);
  }
  return [...apps].sort((a, b) => {
    const aAt = latestActivityByAppId.get(a._id) ?? a._creationTime;
    const bAt = latestActivityByAppId.get(b._id) ?? b._creationTime;
    return bAt - aAt;
  });
}

/**
 * A cache of `useQueries` request maps: one `query` per repo, keyed by
 * `{ repoId }`. `useQueries` resubscribes, and sets state in render, whenever
 * its argument changes identity. A render-local memo did not hold across
 * React's render-phase retry and looped ("Too many re-renders"), so the maps
 * are cached here by their value. Make one cache per call site.
 */
export function perRepoQueryCache<Q, RepoId extends string>() {
  const cache = new Map<
    string,
    Record<string, { query: Q; args: { repoId: RepoId } }>
  >();
  return (
    query: Q,
    queryKey: string,
    repoIds: readonly RepoId[],
  ): Record<string, { query: Q; args: { repoId: RepoId } }> => {
    const key = `${queryKey}:${repoIds.join(",")}`;
    const cached = cache.get(key);
    if (cached) return cached;
    const queries = Object.fromEntries(
      repoIds.map((repoId) => [repoId, { query, args: { repoId } }]),
    );
    cache.set(key, queries);
    return queries;
  };
}

/**
 * How the Work list (web sidebar, phone) groups its rows: by status
 * (`workSections`, the default) or by app (`workAppGroups`). Saved per device.
 */
export const WORK_LIST_GROUPINGS = ["status", "app"] as const;
export type WorkListGrouping = (typeof WORK_LIST_GROUPINGS)[number];

export const WORK_LIST_GROUPING_LABELS: Record<WorkListGrouping, string> =
  {
    status: "Status",
    app: "App",
  };

export function isWorkListGrouping(
  value: string,
): value is WorkListGrouping {
  return WORK_LIST_GROUPINGS.some((grouping) => grouping === value);
}
