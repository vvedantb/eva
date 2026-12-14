import { api, type Id } from "@eva/backend";
import { useQueries } from "convex-helpers/react/cache/hooks";
import type { FunctionReturnType, PaginationResult } from "convex/server";
import { lastResultStore, usePagedColumns } from "./pagedColumns";
import { perRepoQueryCache } from "./sessionList";

const STANDUP_PAGE_SIZE = 10;
const TIMELINE = ["timeline"] as const;
const lastPages = lastResultStore<PaginationResult<FunctionReturnType<typeof api.today.listStandupPage>["page"][number]>>();

/**
 * The Today timeline (web page, phone section): published standups across
 * the given apps, newest first, paged on the server
 * (`today.listStandupPage`). `loadMore` is "Load older".
 */
export function useStandupTimeline(repoIds: readonly Id<"githubRepos">[] | undefined) {
  const column = usePagedColumns(
    api.today.listStandupPage,
    TIMELINE,
    () => (repoIds === undefined ? null : { repoIds: [...repoIds] }),
    STANDUP_PAGE_SIZE,
    lastPages,
  );
  return column("timeline");
}

type StandupStatus = FunctionReturnType<typeof api.today.standupStatus>;

const statusQueries = perRepoQueryCache<typeof api.today.standupStatus, Id<"githubRepos">>();

/** Daily standup on/off and unread state for each app (web Today and rail, phone Today). */
export function useStandupStatuses(
  repoIds: readonly Id<"githubRepos">[],
): (repoId: Id<"githubRepos">) => StandupStatus | undefined {
  const results = useQueries(statusQueries(api.today.standupStatus, "standup-status", repoIds));
  return (repoId) => {
    const result = results[repoId];
    return result instanceof Error ? undefined : result;
  };
}
