import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAction } from "convex/react";
import { api } from "@eva/backend";
import type { Id } from "@eva/backend";
import {
  prCommitsQuery,
  prErrorMessage,
  prHeaderQuery,
  prOverviewQuery,
  type PrCommitsData,
} from "@/lib/prReviewQueries";
import type { PrOverview } from "./_components/prOverviewMeta";
import { catchMutationError } from "@/lib/utils/mutationToast";

export type PrOverviewState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; overview: PrOverview; refreshing: boolean };

export function usePrOverview(
  repoId: Id<"githubRepos">,
  prNumber: number | undefined,
): { state: PrOverviewState; reload: () => void } {
  const getOverview = useAction(api.github.getPullRequestOverview);
  const queryClient = useQueryClient();

  const options = prOverviewQuery(getOverview, repoId, prNumber);
  const query = useQuery(options);
  const reload = useMutation({
    mutationFn: () =>
      prNumber === undefined
        ? Promise.resolve(undefined)
        : catchMutationError(
            getOverview({ repoId, prNumber, force: true }),
            "Couldn't reload pull request",
            "pr-overview-reload",
          ),
    onSuccess: (overview) => {
      if (overview !== undefined) {
        queryClient.setQueryData(options.queryKey, overview);
      }
    },
  });

  const state = ((): PrOverviewState => {
    if (prNumber === undefined) return { status: "idle" };
    if (query.data !== undefined) {
      return {
        status: "ready",
        overview: query.data,
        refreshing: query.isFetching || reload.isPending,
      };
    }
    if (query.isError) {
      return {
        status: "error",
        message: prErrorMessage(query.error, "Couldn't load pull request"),
      };
    }
    return { status: "loading" };
  })();

  return { state, reload: () => reload.mutate() };
}

/**
 * The commits the overview does not carry. GitHub serves its commit listing
 * oldest-first, so a branch longer than one page hides its most recent commits —
 * the timeline offers Load more, and this is what that click runs.
 *
 * Read with `enabled: false`, so mounting the timeline never pulls up to 250
 * commits on its own; the click goes through `fetchQuery`, which fills the same
 * cache entry (and no-ops while it is still fresh), so the reader keeps the
 * expanded timeline when they come back to this pull request.
 */
export function usePrCommits(
  repoId: Id<"githubRepos">,
  prNumber: number,
): {
  commits: PrCommitsData["commits"] | undefined;
  truncated: boolean;
  load: () => void;
  loading: boolean;
  error: string | null;
} {
  const getCommits = useAction(api.github.getPullRequestCommits);
  const queryClient = useQueryClient();

  const options = prCommitsQuery(getCommits, repoId, prNumber);
  const cached = useQuery({ ...options, enabled: false });
  const load = useMutation({
    mutationFn: () => queryClient.fetchQuery(options),
  });

  return {
    commits: cached.data?.commits,
    truncated: cached.data?.truncated === true,
    load: () => load.mutate(),
    loading: load.isPending,
    error: load.isError
      ? prErrorMessage(load.error, "Couldn't load commits")
      : null,
  };
}

export function usePrRefresh(
  repoId: Id<"githubRepos">,
  prNumber: number,
): { refresh: () => void; refreshing: boolean } {
  const getOverview = useAction(api.github.getPullRequestOverview);
  const getHeader = useAction(api.github.getPullRequestHeader);
  const queryClient = useQueryClient();

  const overviewOptions = prOverviewQuery(getOverview, repoId, prNumber);
  const headerOptions = prHeaderQuery(getHeader, repoId, prNumber);

  const refresh = useMutation({
    mutationFn: () =>
      catchMutationError(
        Promise.all([
          getOverview({ repoId, prNumber, force: true }),
          getHeader({ repoId, prNumber, force: true }),
        ]),
        "Couldn't refresh pull request",
        "pr-refresh",
      ),
    onSuccess: ([overview, header]) => {
      queryClient.setQueryData(overviewOptions.queryKey, overview);
      queryClient.setQueryData(headerOptions.queryKey, header);
    },
  });

  return { refresh: () => refresh.mutate(), refreshing: refresh.isPending };
}
