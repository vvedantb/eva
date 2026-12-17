import { api } from "@eva/backend";
import type { Id } from "@eva/backend";
import { type ConvexReactClient, useConvex } from "convex/react";
import { useEffect, useState, useSyncExternalStore } from "react";

type Entry<Result> = {
  result: Result | undefined;
  fetchedAt: number;
  loading: boolean;
  listeners: Set<() => void>;
};

/**
 * A query read once, not followed live: each args key fetches on first use
 * and again when a reader mounts after `maxAgeMs`. For lists whose freshness
 * does not matter enough to re-run them on every write they read.
 */
export function pointInTimeQuery<Args, Result>(
  fetch: (client: ConvexReactClient, args: Args) => Promise<Result>,
  maxAgeMs: number,
) {
  const entries = new Map<string, Entry<Result>>();

  const entryFor = (key: string): Entry<Result> => {
    const existing = entries.get(key);
    if (existing) return existing;
    const entry: Entry<Result> = {
      result: undefined,
      fetchedAt: 0,
      loading: false,
      listeners: new Set(),
    };
    entries.set(key, entry);
    return entry;
  };

  const refresh = (client: ConvexReactClient, key: string, args: Args) => {
    const entry = entryFor(key);
    if (entry.loading || Date.now() - entry.fetchedAt < maxAgeMs) return;
    entry.loading = true;
    fetch(client, args).then(
      (result) => {
        entry.result = result;
        entry.fetchedAt = Date.now();
        entry.loading = false;
        for (const listener of entry.listeners) listener();
      },
      (error: Error) => {
        entry.loading = false;
        console.error("pointInTimeQuery fetch failed", error);
      },
    );
  };

  return function usePointInTimeQuery(args: Args | "skip"): Result | undefined {
    const client = useConvex();
    const key = args === "skip" ? null : JSON.stringify(args);
    const subscribe = (listener: () => void) => {
      if (key === null || args === "skip") return () => {};
      const entry = entryFor(key);
      entry.listeners.add(listener);
      refresh(client, key, args);
      return () => {
        entry.listeners.delete(listener);
      };
    };
    const snapshot = () =>
      key === null ? undefined : entries.get(key)?.result;
    return useSyncExternalStore(subscribe, snapshot, snapshot);
  };
}

/**
 * `#` data candidates for a repo (`mentions.listData`). Every composer used
 * to follow this live, and it re-ran on each session, task or doc write in
 * the repo. The picker can show a list up to a minute old.
 */
export const useMentionData = pointInTimeQuery(
  (client, args: { repoId: Id<"githubRepos"> }) =>
    client.query(api.mentions.listData, args),
  60_000,
);

const useOtherRepoMentionSearch = pointInTimeQuery(
  (client, args: { repoId: Id<"githubRepos">; query: string }) =>
    client.query(api.mentions.searchOtherRepos, args),
  60_000,
);

const OTHER_REPO_SEARCH_DEBOUNCE_MS = 200;
const OTHER_REPO_SEARCH_MIN_LENGTH = 2;

/**
 * `#` candidates from the user's other repos for the query typed after `#`
 * (`mentions.searchOtherRepos`). Waits 200 ms after the last keystroke and
 * needs 2 or more characters; `null` while no `#` picker is open. While the
 * next query loads it keeps the last results, which the picker filters by
 * the current query, so rows do not blink out on each keystroke.
 */
export function useOtherRepoMentionData(
  repoId: Id<"githubRepos"> | undefined,
  hashQuery: string | null,
) {
  const typed = hashQuery?.trim() ?? "";
  const [settled, setSettled] = useState(typed);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(typed), OTHER_REPO_SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [typed]);
  const searching =
    repoId !== undefined && settled.length >= OTHER_REPO_SEARCH_MIN_LENGTH;
  const result = useOtherRepoMentionSearch(
    searching ? { repoId, query: settled } : "skip",
  );
  const [lastResult, setLastResult] = useState(result);
  if (result !== undefined && result !== lastResult) setLastResult(result);
  if (!searching) return undefined;
  return result ?? lastResult;
}
