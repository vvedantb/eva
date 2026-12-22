import {
  api,
  normalizeAIModel,
  storedTraitsFromRepoDefaults,
  type AIModel,
  type Id,
  type StoredModelTraits,
} from "@eva/backend";
import { FALLBACK_GIT_BASE_BRANCH } from "@eva/shared";
import { useQuery } from "convex/react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
  SettingsField,
  SettingsToggleRow,
  SettingsSection,
} from "@vvedantb/ui";
import { BranchSelect } from "@/lib/components/BranchSelect";
import { useAvailableAiModels } from "@/lib/hooks/useAvailableAiModels";
import { ConfigModelField } from "./ConfigModelField";
import { AveRepoToggleRow } from "./AveRepoToggleRow";

type RepoConfigFields = {
  defaultBaseBranch?: string;
  defaultModel?: string;
  defaultReasoningLevel?: StoredModelTraits["effortLevel"];
  defaultThinkingEnabled?: boolean;
  defaultUse1mContext?: boolean;
  defaultFastMode?: boolean;
  sandboxReadExcluded?: boolean;
  sandboxProvider?: SandboxProvider;
  agentMemoryEnabled?: boolean;
};

type SandboxProvider = "vercel" | "boat";

function isSandboxProvider(value: string): value is SandboxProvider {
  return value === "vercel" || value === "boat";
}

type UpdateRepoConfig = (args: {
  repoId: Id<"githubRepos">;
  defaultBaseBranch?: string;
  defaultModel?: AIModel;
  defaultReasoningLevel?: StoredModelTraits["effortLevel"];
  defaultThinkingEnabled?: boolean;
  defaultUse1mContext?: boolean;
  defaultFastMode?: boolean;
  sandboxReadExcluded?: boolean;
  sandboxProvider?: SandboxProvider;
  agentMemoryEnabled?: boolean;
}) => void;

export function RepositorySettingsSection({
  repoId,
  repo,
  updateConfig,
}: {
  repoId: Id<"githubRepos">;
  repo: RepoConfigFields;
  updateConfig: UpdateRepoConfig;
}) {
  const defaultModels = useAvailableAiModels(repoId, repo.defaultModel);
  const hasBoatApiKey = useQuery(api.repoEnvVars.hasBoatApiKey, { repoId });
  const sandboxProvider = repo.sandboxProvider ?? "vercel";

  return (
    <>
      <SettingsSection title="Defaults">
        <div className="grid gap-5">
          <SettingsField
            label="Base branch"
          >
            <BranchSelect
              value={repo.defaultBaseBranch ?? FALLBACK_GIT_BASE_BRANCH}
              onValueChange={(val) =>
                updateConfig({ repoId, defaultBaseBranch: val || undefined })
              }
              className="h-9"
              placeholder="Select a branch"
            />
          </SettingsField>

          <ConfigModelField
            label="Default model"
            state={defaultModels}
            traits={storedTraitsFromRepoDefaults(repo)}
            onValueChange={(nextModel) => {
              updateConfig({
                repoId,
                defaultModel: normalizeAIModel(nextModel),
              });
            }}
            onTraitsChange={(partial) => {
              updateConfig({
                repoId,
                ...(partial.effortLevel !== undefined
                  ? { defaultReasoningLevel: partial.effortLevel }
                  : {}),
                ...(partial.thinkingEnabled !== undefined
                  ? { defaultThinkingEnabled: partial.thinkingEnabled }
                  : {}),
                ...(partial.use1mContext !== undefined
                  ? { defaultUse1mContext: partial.use1mContext }
                  : {}),
                ...(partial.fastMode !== undefined
                  ? { defaultFastMode: partial.fastMode }
                  : {}),
              });
            }}
          />
        </div>
      </SettingsSection>

      <SettingsSection
        title="Sandboxes"
        bodyVariant="list"
      >
        <SettingsToggleRow
          title="Sandbox provider"
          description={
            hasBoatApiKey === false && sandboxProvider !== "boat"
              ? "Where new sandboxes run. Add BOAT_API_KEY in Env Variables to use Boat."
              : "Where new sandboxes run. Running sandboxes stay put; switching rebuilds the snapshot."
          }
          action={
            <Select
              value={sandboxProvider}
              onValueChange={(next) => {
                if (isSandboxProvider(next) && next !== sandboxProvider) {
                  updateConfig({ repoId, sandboxProvider: next });
                }
              }}
            >
              <SelectTrigger
                className="h-8 w-[110px] text-xs"
                aria-label="Sandbox provider"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="vercel">Vercel</SelectItem>
                <SelectItem value="boat" disabled={hasBoatApiKey !== true}>
                  Boat
                </SelectItem>
              </SelectContent>
            </Select>
          }
        />
        <SettingsToggleRow
          title="Usable by other sandboxes"
          action={
            <Switch
              checked={repo.sandboxReadExcluded !== true}
              onCheckedChange={(nextOn) =>
                updateConfig({ repoId, sandboxReadExcluded: !nextOn })
              }
              aria-label="Usable by other sandboxes"
            />
          }
        />
        <SettingsToggleRow
          title="Agent memory"
          action={
            <Switch
              checked={repo.agentMemoryEnabled === true}
              onCheckedChange={(nextOn) =>
                updateConfig({ repoId, agentMemoryEnabled: nextOn })
              }
              aria-label="Agent memory"
            />
          }
        />
        <AveRepoToggleRow repoId={repoId} />
      </SettingsSection>
    </>
  );
}
