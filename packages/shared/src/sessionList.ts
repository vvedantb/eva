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
 * How the Sessions list (web sidebar, phone) groups its active rows: not at
 * all (one list, `flatSessionRows`) or by app (each app a group). Saved per
 * device.
 */
export const SESSION_LIST_GROUPINGS = ["none", "app"] as const;
export type SessionListGrouping = (typeof SESSION_LIST_GROUPINGS)[number];

export const SESSION_LIST_GROUPING_LABELS: Record<SessionListGrouping, string> =
  {
    none: "None",
    app: "App",
  };

export function isSessionListGrouping(
  value: string,
): value is SessionListGrouping {
  return SESSION_LIST_GROUPINGS.some((grouping) => grouping === value);
}

/** The ungrouped lists' top section: rows where Eva waits for an answer. */
export const NEEDS_YOU_LABEL = "Needs you";

/**
 * An ungrouped list (Sessions, Projects) split into Needs you (rows awaiting
 * an answer) and the rest, each keeping the order it came in.
 */
export function splitNeedsYou<T>(
  rows: readonly T[],
  isAwaitingAnswer: (row: T) => boolean,
): { needsYou: T[]; rest: T[] } {
  const needsYou: T[] = [];
  const rest: T[] = [];
  for (const row of rows) (isAwaitingAnswer(row) ? needsYou : rest).push(row);
  return { needsYou, rest };
}

/**
 * The ungrouped Sessions list: every app's rows in one list, each session
 * once (a linked-in row shows under the first app that lists it), sorted by
 * `order`, split by `splitNeedsYou`. A session leaves only when someone marks
 * it done.
 */
export function flatSessionRows<
  S extends ListedSession & { _id: string; isAwaitingAnswer?: boolean },
  R,
>(
  entries: ReadonlyArray<{ repo: R; sessions: readonly S[] | undefined }>,
  order: SessionSortOrder,
): { needsYou: Array<{ session: S; repo: R }>; rest: Array<{ session: S; repo: R }> } {
  const repoOf = new Map<string, R>();
  const sessions: S[] = [];
  for (const entry of entries) {
    for (const session of entry.sessions ?? []) {
      if (repoOf.has(session._id)) continue;
      repoOf.set(session._id, entry.repo);
      sessions.push(session);
    }
  }
  const rows = sortSessionsForSidebar(sessions, order).flatMap((session) => {
    const repo = repoOf.get(session._id);
    return repo === undefined ? [] : [{ session, repo }];
  });
  return splitNeedsYou(rows, (row) => row.session.isAwaitingAnswer === true);
}
