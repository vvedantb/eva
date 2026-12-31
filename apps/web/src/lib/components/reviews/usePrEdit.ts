import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAction } from "convex/react";
import { api } from "@eva/backend";
import type { Id } from "@eva/backend";
import {
  prErrorMessage,
  prHeaderQuery,
  prOverviewQuery,
  putNewerResult,
} from "@/lib/prReviewQueries";

export function usePrEdit(
  repoId: Id<"githubRepos">,
  prNumber: number,
  onSaved?: () => void,
): {
  save: (fields: { title?: string; body?: string }) => void;
  saveAsync: (fields: { title?: string; body?: string }) => Promise<unknown>;
  saving: boolean;
  error: string | null;
} {
  const updatePr = useAction(api.github.updatePullRequest);
  const getOverview = useAction(api.github.getPullRequestOverview);
  const getHeader = useAction(api.github.getPullRequestHeader);
  const queryClient = useQueryClient();

  const overviewKey = prOverviewQuery(getOverview, repoId, prNumber).queryKey;
  const headerKey = prHeaderQuery(getHeader, repoId, prNumber).queryKey;

  const save = useMutation({
    mutationFn: (fields: { title?: string; body?: string }) =>
      updatePr({ repoId, prNumber, ...fields }),
    onSuccess: async ({ title, body }) => {
      await Promise.all([
        putNewerResult(queryClient, overviewKey, (prev) =>
          prev === undefined ? prev : { ...prev, title, body },
        ),
        putNewerResult(queryClient, headerKey, (prev) =>
          prev === undefined ? prev : { ...prev, title },
        ),
      ]);
      void queryClient.invalidateQueries({ queryKey: ["pr", "list", repoId] });
      onSaved?.();
    },
  });

  return {
    save: (fields) => save.mutate(fields),
    saveAsync: save.mutateAsync,
    saving: save.isPending,
    error: save.isError
      ? prErrorMessage(save.error, "Couldn't save the change")
      : null,
  };
}
