import { useMutation } from "convex/react";
import { patchLoadedQuery } from "@vvedantb/server";
import { api } from "@eva/backend";
import { useRepo } from "@/lib/contexts/RepoContext";
import { SettingsPage } from "@/lib/components/settings/SettingsPage";
import { Textarea, SettingsSection } from "@vvedantb/ui";
import { LogoSettingsSection } from "./_components/LogoSettingsSection";
import { useDraftField } from "@eva/shared/draftField";
import { catchMutationError } from "@/lib/utils/mutationToast";
import { EvaConfigSection } from "@/lib/components/evaConfig/EvaConfigSection";

const COMMAND_TEXTAREA_CLASS = "resize-y bg-background font-mono text-xs";

export function AppClient() {
  const { repoId } = useRepo();
  return (
    <SettingsPage title="App">
      <LogoSettingsSection key={`logo-${repoId}`} repoId={repoId} />
      <InstructionsSection key={`instructions-${repoId}`} />
      <EvaConfigSection />
    </SettingsPage>
  );
}

function InstructionsSection() {
  const { repo, repoId, owner, name } = useRepo();
  const appName = repo.rootDirectory?.split("/").pop();
  const updateConfig = useMutation(
    api.githubRepos.updateConfig,
  ).withOptimisticUpdate((localStore, args) => {
    const { repoId: _id, ...safeFields } = args;
    patchLoadedQuery(
      localStore,
      api.githubRepos.getByOwnerAndName,
      { owner, name, appName },
      (current) => current && { ...current, ...safeFields },
    );
  });

  const prompt = useDraftField(repo.systemPrompt ?? "", (systemPrompt) =>
    catchMutationError(
      updateConfig({ repoId, systemPrompt }),
      "Couldn't save app settings",
      "app-config-save",
    ),
  );

  return (
    <SettingsSection title="Instructions">
      <Textarea
        value={prompt.value}
        onChange={(e) => prompt.setDraft(e.target.value)}
        onBlur={prompt.commit}
        className={`h-28 ${COMMAND_TEXTAREA_CLASS}`}
        placeholder="e.g. run pnpm migrate after backend changes"
      />
    </SettingsSection>
  );
}
