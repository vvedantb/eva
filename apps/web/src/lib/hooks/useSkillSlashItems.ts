import { useQuery } from "convex-helpers/react/cache/hooks";
import { api, type AIProvider, type Id } from "@eva/backend";
import { harnessCatalogProvider, skillSlashItems } from "@eva/shared";
import { useRepoSkillPicker } from "@eva/shared/repoSkillPicker";
import type { SlashItem } from "@/lib/components/mentions";

export function useSkillSlashItems(
  repoId: Id<"githubRepos"> | undefined,
  provider?: AIProvider,
): SlashItem[] {
  const repoSkills = useRepoSkillPicker(repoId) ?? [];
  const systemSkills =
    useQuery(api.repoSystemSkills.listForRepo, repoId ? { repoId } : "skip") ??
    [];
  const catalogProvider = harnessCatalogProvider(provider);
  const harnessCatalog = useQuery(
    api.harnessSkills.getForProvider,
    catalogProvider && repoId ? { provider: catalogProvider } : "skip",
  );
  if (repoId === undefined) return [];
  return skillSlashItems(
    repoSkills,
    systemSkills,
    provider,
    harnessCatalog?.skills,
  );
}
