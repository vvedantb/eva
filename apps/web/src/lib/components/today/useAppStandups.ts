import { useQueries } from "convex/react";
import { api, type Id } from "@eva/backend";
import { perRepoQueryCache } from "@eva/shared";
import type { FunctionReturnType } from "convex/server";

type RepoId = Id<"githubRepos">;
type StandupStatus = FunctionReturnType<typeof api.today.standupStatus>;
type StandupEntries = FunctionReturnType<typeof api.today.listStandups>;

const statusQueries = perRepoQueryCache<typeof api.today.standupStatus, RepoId>();
const listQueries = perRepoQueryCache<typeof api.today.listStandups, RepoId>();

function loaded<T>(result: T | Error | undefined): T | undefined {
  return result instanceof Error ? undefined : result;
}

/** Daily standup on/off and unread state for each app. */
export function useStandupStatuses(
  repoIds: readonly RepoId[],
): (repoId: RepoId) => StandupStatus | undefined {
  const results = useQueries(
    statusQueries(api.today.standupStatus, "standup-status", repoIds),
  );
  return (repoId) => loaded(results[repoId]);
}

/** Each app's published standups; undefined until every app has loaded. */
export function useStandupLists(
  repoIds: readonly RepoId[],
): Array<{ repoId: RepoId; entries: StandupEntries }> | undefined {
  const results = useQueries(
    listQueries(api.today.listStandups, "standup-list", repoIds),
  );
  const lists = repoIds.map((repoId) => ({
    repoId,
    entries: results[repoId],
  }));
  if (lists.some(({ entries }) => entries === undefined)) return undefined;
  return lists.map(({ repoId, entries }) => ({
    repoId,
    entries: loaded(entries) ?? [],
  }));
}
