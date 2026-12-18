import { api, type Id } from "@eva/backend";
import { chatCompletionContext } from "@eva/shared/inlineSuggestion";
import { repoBasePath } from "@eva/shared";
import { useQuery } from "convex/react";

export function useCompletionHint(hint: string | undefined): string | undefined {
  const on = useQuery(api.auth.getExperimentalFlags, {})?.composerAutocomplete === true;
  return on ? hint : undefined;
}

export function useChatCompletionHint(repoId: Id<"githubRepos"> | undefined): string | undefined {
  const repo = useQuery(api.githubRepos.get, repoId ? { id: repoId } : "skip");
  return useCompletionHint(repo ? chatCompletionContext(repoBasePath(repo)) : undefined);
}
