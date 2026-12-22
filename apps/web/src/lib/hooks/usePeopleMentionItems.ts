import { useQuery } from "convex-helpers/react/cache/hooks";
import { api } from "@eva/backend";
import type { Id } from "@eva/backend";
import { peopleMentionItems } from "@eva/shared";
import type { MentionItem } from "@/lib/components/mentions";

export function usePeopleMentionItems(
  repoId: Id<"githubRepos"> | undefined,
): MentionItem<Id<"users">>[] {
  const members = useQuery(
    api.teamMembers.listForRepo,
    repoId ? { repoId } : "skip",
  );
  return members ? peopleMentionItems(members) : [];
}
