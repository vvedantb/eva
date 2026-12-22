import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAction } from "convex/react";
import { api } from "@eva/backend";
import type { Id } from "@eva/backend";
import {
  prErrorMessage,
  prHeaderQuery,
  prOverviewQuery,
} from "@/lib/prReviewQueries";

export function usePrEdit(
  repoId: Id<"githubRepos">,
  prNumber: number,
  onSaved?: () => void,
): {
  save: (fields: { title?: string; body?: string }) => void;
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
    onSuccess: ({ title, body }) => {
      queryClient.setQueryData(overviewKey, (prev) =>
        prev === undefined ? prev : { ...prev, title, body },
      );
      queryClient.setQueryData(headerKey, (prev) =>
        prev === undefined ? prev : { ...prev, title },
      );
      void queryClient.invalidateQueries({ queryKey: ["pr", "list", repoId] });
      onSaved?.();
    },
  });

  return {
    save: (fields) => save.mutate(fields),
    saving: save.isPending,
    error: save.isError
      ? prErrorMessage(save.error, "Couldn't save the change")
      : null,
  };
}
