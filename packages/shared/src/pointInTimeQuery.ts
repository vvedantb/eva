import { api } from "@eva/backend";
import type { Id } from "@eva/backend";
import { type ConvexReactClient, useConvex } from "convex/react";
import { useEffect, useState, useSyncExternalStore } from "react";

const RETRY_AFTER_FAILURE_MS = 2_000;

type Entry<Result> = {
  result: Result | undefined;
  staleAt: number;
  loading: boolean;
  listeners: Set<() => void>;
};

export function pointInTimeQuery<Args, Result>(
  fetch: (client: ConvexReactClient, args: Args) => Promise<Result>,
  maxAgeMs: number,
  failedResult?: Result,
) {
  const entries = new Map<string, Entry<Result>>();

  const entryFor = (key: string): Entry<Result> => {
    const existing = entries.get(key);
    if (existing) return existing;
    const entry: Entry<Result> = {
      result: undefined,
      staleAt: 0,
      loading: false,
      listeners: new Set(),
    };
    entries.set(key, entry);
    return entry;
  };

  const refresh = (client: ConvexReactClient, key: string, args: Args) => {
    const entry = entryFor(key);
    if (entry.loading || Date.now() < entry.staleAt) return;
    entry.loading = true;
    if (entry.result === failedResult) entry.result = undefined;
    fetch(client, args).then(
      (result) => {
        entry.result = result;
        entry.staleAt = Date.now() + maxAgeMs;
        entry.loading = false;
        for (const listener of entry.listeners) listener();
      },
      (error: Error) => {
        entry.loading = false;
        entry.staleAt = Date.now() + RETRY_AFTER_FAILURE_MS;
        entry.result ??= failedResult;
        console.error("pointInTimeQuery fetch failed", error);
        for (const listener of entry.listeners) listener();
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

export const useMentionData = pointInTimeQuery(
  (client, args: { repoId: Id<"githubRepos"> }) =>
    client.query(api.mentions.listData, args),
  60_000,
  [],
);

export const useRepoTags = pointInTimeQuery(
  (client, args: { repoId: Id<"githubRepos"> }) =>
    client.query(api.sessions.listTags, args),
  60_000,
);

const useOtherRepoMentionSearch = pointInTimeQuery(
  (client, args: { repoId: Id<"githubRepos">; query: string }) =>
    client.query(api.mentions.searchOtherRepos, args),
  60_000,
);

const OTHER_REPO_SEARCH_DEBOUNCE_MS = 200;
const OTHER_REPO_SEARCH_MIN_LENGTH = 2;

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
