import type { Id } from "@eva/backend";
import { dataMentionItems, type MentionItem, type MentionTrigger } from "./mentionComposer";
import { useMentionData, useOtherRepoMentionData } from "./pointInTimeQuery";

export type HashMentionItems = { items: MentionItem[]; loading: boolean };

export function useHashMentionItems(
  repoId: Id<"githubRepos"> | undefined,
  trigger: MentionTrigger | null | undefined,
  homeRepoOnly = false,
): HashMentionItems {
  const query = trigger?.kind === "hash" ? trigger.query : null;
  const wanted = repoId !== undefined && query !== null;
  const home = useMentionData(wanted ? { repoId } : "skip");
  const otherRepos = useOtherRepoMentionData(homeRepoOnly ? undefined : repoId, query);
  return {
    items: dataMentionItems([...(home ?? []), ...(otherRepos ?? [])]),
    loading: wanted && home === undefined,
  };
}
