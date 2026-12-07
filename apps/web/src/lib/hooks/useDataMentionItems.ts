import type { Id } from "@eva/backend";
import { dataMentionItems } from "@eva/shared";
import { useMentionData } from "@eva/shared/pointInTimeQuery";
import type { MentionItem } from "@/lib/components/mentions";

/** Loads Data `@` mention candidates (docs, sessions, projects, quick tasks). */
export function useDataMentionItems(
  repoId: Id<"githubRepos"> | undefined,
): MentionItem[] {
  const data = useMentionData(repoId ? { repoId } : "skip");
  return data ? dataMentionItems(data) : [];
}
