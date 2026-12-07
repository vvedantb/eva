export const APP_SORT_ORDERS = ["updated_at", "created_at", "manual"] as const;
export type AppSortOrder = (typeof APP_SORT_ORDERS)[number];

export const SESSION_SORT_ORDERS = ["updated_at", "created_at"] as const;
export type SessionSortOrder = (typeof SESSION_SORT_ORDERS)[number];

/** Activity timestamp for sidebar session rows. */
export function sessionActivityAt(session: {
  updatedAt?: number;
  _creationTime: number;
}): number {
  return session.updatedAt ?? session._creationTime;
}

/** The Sessions list options (the web sidebar's options menu), web and phone. */
export const APP_SORT_LABELS: Record<AppSortOrder, string> = {
  updated_at: "Last user message",
  created_at: "Created at",
  manual: "Manual",
};

export const SESSION_SORT_LABELS: Record<SessionSortOrder, string> = {
  updated_at: "Last user message",
  created_at: "Created at",
};

/** Rows each section shows before "Show more" ("Visible threads"). */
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

/**
 * Keeps only sessions `userId` started ("Only my sessions"). Stays
 * `undefined` (loading) while the rows or the current user are still loading.
 */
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

interface ListedSession {
  _creationTime: number;
  updatedAt?: number;
}

export interface SessionListEntry<S, R> {
  _id: string;
  _creationTime: number;
  repo: R;
  sessions: S[] | undefined;
}

/**
 * The Sessions list's app sections, in order. `order` sorts the apps by the
 * rows each shows.
 */
export function sessionListEntries<
  S extends ListedSession,
  R extends { _id: string; _creationTime: number },
>(
  lists: ReadonlyArray<{ repo: R; sessions: readonly S[] | undefined }>,
  order: AppSortOrder,
): Array<SessionListEntry<S, R>> {
  const latestActivityById = new Map<string, number>();
  const entries = lists.map(({ repo, sessions }): SessionListEntry<S, R> => {
    let latest = 0;
    for (const session of sessions ?? []) {
      latest = Math.max(latest, sessionActivityAt(session));
    }
    if (latest > 0) latestActivityById.set(repo._id, latest);
    return {
      _id: repo._id,
      _creationTime: repo._creationTime,
      repo,
      sessions: sessions ? [...sessions] : undefined,
    };
  });
  return sortAppsForSidebar(entries, order, latestActivityById);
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
 * How the Sessions list (web sidebar, phone) groups its active rows: by app
 * (each app a group) or by `SessionListStatus`. Saved per device.
 */
export const SESSION_LIST_GROUPINGS = ["app", "status"] as const;
export type SessionListGrouping = (typeof SESSION_LIST_GROUPINGS)[number];

export const SESSION_LIST_GROUPING_LABELS: Record<SessionListGrouping, string> =
  {
    app: "App",
    status: "Status",
  };

export function isSessionListGrouping(
  value: string,
): value is SessionListGrouping {
  return SESSION_LIST_GROUPINGS.some((grouping) => grouping === value);
}

/**
 * A session's group when the list groups by status, in list order. Derived
 * from what a session has today; B2's task statuses replace it.
 */
export const SESSION_LIST_STATUSES = [
  "needs_you",
  "working",
  "in_review",
  "idle",
  "finished",
] as const;
export type SessionListStatus = (typeof SESSION_LIST_STATUSES)[number];

export const SESSION_LIST_STATUS_LABELS: Record<SessionListStatus, string> = {
  needs_you: "Needs you",
  working: "Working",
  in_review: "In review",
  idle: "Idle",
  finished: "Finished",
};

/**
 * Needs you while Eva waits for an answer, Working while a turn runs, In
 * review while its PR is open, Finished once the PR is merged or closed,
 * else Idle (no PR, or a draft one).
 */
export function sessionListStatus(session: {
  isAwaitingAnswer?: boolean;
  isExecuting?: boolean;
  prState?: string;
}): SessionListStatus {
  if (session.isAwaitingAnswer === true) return "needs_you";
  if (session.isExecuting === true) return "working";
  if (session.prState === "open") return "in_review";
  if (session.prState === "merged" || session.prState === "closed") {
    return "finished";
  }
  return "idle";
}
