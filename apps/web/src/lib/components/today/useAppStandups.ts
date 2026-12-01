import { useQueries } from "convex-helpers/react/cache/hooks";
import { api, type Id } from "@eva/backend";
import { perRepoQueryCache } from "@eva/shared";
import type { FunctionReturnType } from "convex/server";

type RepoId = Id<"githubRepos">;
type StandupStatus = FunctionReturnType<typeof api.today.standupStatus>;

const statusQueries = perRepoQueryCache<typeof api.today.standupStatus, RepoId>();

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
