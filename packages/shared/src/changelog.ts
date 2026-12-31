import { api } from "@eva/backend";
import { usePaginatedQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useEffect } from "react";

export type ChangelogEntry = FunctionReturnType<typeof api.changelog.listChangelog>["page"][number];

const PAGE_SIZE = 5;
const ENTRY_LIMIT = 50;

export function useChangelog() {
  const { results, status, loadMore } = usePaginatedQuery(
    api.changelog.listChangelog, {}, { initialNumItems: PAGE_SIZE },
  );
  // Successful runs without a published summary can leave an entire page empty.
  useEffect(() => {
    if (results.length === 0 && status === "CanLoadMore") loadMore(PAGE_SIZE);
  }, [results.length, status, loadMore]);
  return {
    entries: results.length === 0 && status !== "Exhausted" ? undefined : results.slice(0, ENTRY_LIMIT),
    loadingMore: status === "LoadingMore",
    showOlder: status === "CanLoadMore" && results.length < ENTRY_LIMIT
      ? () => loadMore(PAGE_SIZE)
      : undefined,
  };
}
