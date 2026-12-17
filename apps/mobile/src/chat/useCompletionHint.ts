import { api, type Id } from "@eva/backend";
import { chatCompletionContext } from "@eva/shared/inlineSuggestion";
import { repoBasePath } from "@eva/shared";
import { useQuery } from "convex/react";

/** `hint` while the web's `composerAutocomplete` flag is on, else undefined: `useInlineSuggestion`'s switch, as the web fields read it. */
export function useCompletionHint(hint: string | undefined): string | undefined {
  const on = useQuery(api.auth.getExperimentalFlags, {})?.composerAutocomplete === true;
  return on ? hint : undefined;
}

/** A chat composer's completion hint: an agent message for the chat's repo (the web `chatCompletionContext`), behind the flag. */
export function useChatCompletionHint(repoId: Id<"githubRepos"> | undefined): string | undefined {
  const repo = useQuery(api.githubRepos.get, repoId ? { id: repoId } : "skip");
  return useCompletionHint(repo ? chatCompletionContext(repoBasePath(repo)) : undefined);
}
