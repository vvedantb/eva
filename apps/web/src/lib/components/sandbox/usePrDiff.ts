import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAction } from "convex/react";
import { api } from "@eva/backend";
import type { Id } from "@eva/backend";
import { prNumberFromGithubUrl } from "@eva/shared";
import {
  prDiffQuery,
  putNewerResult,
  toPrDiffData,
  type PrDiffData,
} from "@/lib/prReviewQueries";

export type PrDiffState =
  | { status: "loading" }
  | { status: "error" }
  | ({
      status: "ready";
      refreshing: boolean;
    } & PrDiffData);

export function usePrDiff(
  prUrl: string | undefined,
  repoId: Id<"githubRepos">,
): { state: PrDiffState; refresh: () => void } {
  const getPrDiff = useAction(api.github.getPrDiff);
  const queryClient = useQueryClient();
  const prNumber =
    prUrl === undefined ? undefined : prNumberFromGithubUrl(prUrl);

  const options = prDiffQuery(getPrDiff, repoId, prNumber);
  const query = useQuery(options);

  const refresh = useMutation({
    mutationFn: (number: number) =>
      getPrDiff({ repoId, prNumber: number, force: true }).then(toPrDiffData),
    scope: { id: `pr-diff-refresh:${repoId}:${prNumber}` },
    onSuccess: (data) =>
      putNewerResult(queryClient, options.queryKey, () => data),
  });

  const state = ((): PrDiffState => {
    if (prUrl === undefined) return { status: "loading" };
    if (prNumber === undefined) return { status: "error" };
    if (query.data !== undefined) {
      return {
        status: "ready",
        ...query.data,
        refreshing: query.isFetching || refresh.isPending,
      };
    }
    return query.isError ? { status: "error" } : { status: "loading" };
  })();

  return {
    state,
    refresh: () => {
      if (prNumber !== undefined) refresh.mutate(prNumber);
    },
  };
}
