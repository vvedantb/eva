import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAction } from "convex/react";
import type { FunctionArgs } from "convex/server";
import { api, type Id } from "@eva/backend";
import { toast } from "@vvedantb/ui";
import { prErrorMessage } from "@/lib/prReviewQueries";

type MetaField = FunctionArgs<typeof api.github.setPullRequestMeta>["field"];

export function usePrMetaEdit(
  repoId: Id<"githubRepos">,
  prNumber: number,
  onSaved: () => void,
) {
  const listCandidates = useAction(api.github.listPullRequestCandidates);
  const queryClient = useQueryClient();

  const options = {
    queryKey: ["pr-meta-candidates", repoId] as const,
    queryFn: () => listCandidates({ repoId }),
    staleTime: 5 * 60 * 1000,
  };
  const cached = useQuery({ ...options, enabled: false });
  const load = useMutation({
    mutationFn: () => queryClient.fetchQuery(options),
  });

  return {
    candidates: cached.data,
    loading: load.isPending || cached.isFetching,
    loadCandidates: () => load.mutate(),
    reviewers: useMetaField(repoId, prNumber, "reviewers", onSaved),
    assignees: useMetaField(repoId, prNumber, "assignees", onSaved),
    labels: useMetaField(repoId, prNumber, "labels", onSaved),
  };
}

function useMetaField(
  repoId: Id<"githubRepos">,
  prNumber: number,
  field: MetaField,
  onSaved: () => void,
) {
  const setMeta = useAction(api.github.setPullRequestMeta);
  const save = useMutation({
    mutationFn: (change: { value: string; selected: boolean }) =>
      setMeta({ repoId, prNumber, field, ...change }),
    onSuccess: () => onSaved(),
    onError: (error) =>
      toast.error(prErrorMessage(error, `Couldn't change the ${field}`)),
  });
  return {
    saving: save.isPending,
    toggle: (value: string, selected: boolean) =>
      save.mutate({ value, selected }),
  };
}
