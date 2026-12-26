import { useId } from "react";
import {
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SettingsField,
  SettingsSection,
} from "@vvedantb/ui";
import type { Id } from "@eva/backend";
import { useDraftField } from "@eva/shared/draftField";
import { catchMutationError } from "@/lib/utils/mutationToast";
import {
  DEFAULT_SANDBOX_SIZE,
  SANDBOX_SIZE_OPTIONS,
  type SandboxProviderKind,
  type SandboxSize,
} from "@eva/shared";
import { isAppRepo } from "../_utils";
import { DomainsSection } from "./DomainsSection";
import { SandboxProviderField } from "./SandboxProviderField";

type UpdateRepoConfig = (args: {
  repoId: Id<"githubRepos">;
  deploymentProjectName?: string;
  domains?: string[];
  sandboxSize?: SandboxSize;
}) => Promise<null>;

export function AppSettingsSection({
  repoId,
  repo,
  updateConfig,
}: {
  repoId: Id<"githubRepos">;
  repo: {
    rootDirectory?: string;
    deploymentProjectName?: string;
    domains?: string[];
    sandboxProvider?: SandboxProviderKind;
    sandboxSize?: SandboxSize;
  };
  updateConfig: UpdateRepoConfig;
}) {
  const sandboxSizeFieldId = useId();
  const savedProject = repo.deploymentProjectName ?? "";
  const project = useDraftField(savedProject, (text) => {
    const deploymentProjectName = text.trim();
    if (deploymentProjectName === savedProject) return;
    return catchMutationError(
      updateConfig({ repoId, deploymentProjectName }),
      "Couldn't save app settings",
      "app-config-save",
    );
  });
  return (
    <SettingsSection
      title="This app"
    >
      <div className="grid gap-5">
        {isAppRepo(repo) ? (
          <SettingsField
            label="Deployment project"
          >
            <Input
              className="h-9"
              placeholder="e.g. my-vercel-project"
              value={project.value}
              onChange={(e) => project.setDraft(e.target.value)}
              onBlur={project.commit}
            />
          </SettingsField>
        ) : null}

        <SandboxProviderField repoId={repoId} provider={repo.sandboxProvider} />

        <SettingsField
          label="Sandbox size"
          htmlFor={sandboxSizeFieldId}
          description="Applies to new sandboxes."
        >
          <Select
            value={repo.sandboxSize ?? DEFAULT_SANDBOX_SIZE}
            onValueChange={(value) => {
              const option = SANDBOX_SIZE_OPTIONS.find(
                (size) => size.value === value,
              );
              if (option) void updateConfig({ repoId, sandboxSize: option.value });
            }}
          >
            <SelectTrigger id={sandboxSizeFieldId} className="h-9">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SANDBOX_SIZE_OPTIONS.map((size) => (
                <SelectItem key={size.value} value={size.value}>
                  {size.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </SettingsField>

        <DomainsSection
          repoId={repoId}
          domains={repo.domains ?? []}
          updateConfig={updateConfig}
        />
      </div>
    </SettingsSection>
  );
}
