import { useMutation, useQuery } from "convex/react";
import { patchLoadedQuery } from "@vvedantb/server";
import { api } from "@eva/backend";
import type { Id } from "@eva/backend";
import { Button, Input, SettingsField, SettingsSection } from "@vvedantb/ui";
import { IconPhoto } from "@tabler/icons-react";
import { catchMutationError } from "@/lib/utils/mutationToast";
import { useRepo } from "@/lib/contexts/RepoContext";
import { repoDisplayLabel } from "@/lib/utils/repoGrouping";

export function LogoSettingsSection({ repoId }: { repoId: Id<"githubRepos"> }) {
  const { repo, owner, name } = useRepo();
  const logoUrl = useQuery(api.githubRepos.getLogoUrl, { repoId });
  const refreshLogo = useMutation(api.githubRepos.refreshLogo);
  const appName = repo.rootDirectory?.split("/").pop();
  const fallbackName = repoDisplayLabel({
    name: repo.name,
    rootDirectory: repo.rootDirectory,
  });

  const updateConfig = useMutation(
    api.githubRepos.updateConfig,
  ).withOptimisticUpdate((localStore, args) => {
    if (args.label === undefined) return;
    const label = args.label.trim() || undefined;
    patchLoadedQuery(
      localStore,
      api.githubRepos.getByOwnerAndName,
      { owner, name, appName },
      (current) => current && { ...current, label },
    );
  });

  const handleLabelBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    const next = e.target.value;
    if (next === (repo.label ?? "")) return;
    updateConfig({ repoId, label: next });
  };

  return (
    <SettingsSection
      title="Identity"
    >
      <div className="grid gap-5">
        <SettingsField
          label="Display name"
        >
          <Input
            key={`label-${repoId}`}
            className="h-9"
            placeholder={fallbackName}
            defaultValue={repo.label ?? ""}
            onBlur={handleLabelBlur}
          />
        </SettingsField>

        <div className="flex items-center gap-3">
          <div className="flex size-14 items-center justify-center overflow-hidden rounded-control bg-surface-secondary outline outline-1 outline-black/10 dark:outline-white/10">
            {logoUrl ? (
              <img src={logoUrl} alt="" className="size-full object-cover" />
            ) : (
              <IconPhoto size={24} className="text-muted-foreground" />
            )}
          </div>

          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              void catchMutationError(
                refreshLogo({ repoId }),
                "Couldn't refresh logo",
                "repo-logo-refresh",
              )
            }
          >
            Refresh from codebase
          </Button>
        </div>
      </div>
    </SettingsSection>
  );
}
