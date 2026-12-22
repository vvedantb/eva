import type { FunctionArgs } from "convex/server";
import {
  normalizeAIModel,
  type api,
  type Doc,
  type StoredModelTraits,
} from "@eva/backend";
import { SettingsSection, SettingsToggleRow } from "@vvedantb/ui";
import { ModelSelectWithTraits } from "@/lib/components/ModelSelectWithTraits";
import { useRepo } from "@/lib/contexts/RepoContext";
import {
  useAutomationOwnerProviderAccounts,
  useAvailableAiModels,
} from "@/lib/hooks/useAvailableAiModels";

export function AutomationModelSection({
  automation,
  commit,
}: {
  automation: Doc<"automations">;
  commit: (
    fields: Pick<
      FunctionArgs<typeof api.automations.update>,
      | "model"
      | "providerAccountId"
      | "reasoningLevel"
      | "thinkingEnabled"
      | "use1mContext"
      | "fastMode"
    >,
  ) => void;
}) {
  const { repo, repoId } = useRepo();
  const model = normalizeAIModel(automation.model ?? repo.defaultModel);
  const { options } = useAvailableAiModels(repoId, model);
  const accounts = useAutomationOwnerProviderAccounts(automation._id);
  const traits: StoredModelTraits = {
    effortLevel: automation.reasoningLevel ?? repo.defaultReasoningLevel,
    thinkingEnabled: automation.thinkingEnabled ?? repo.defaultThinkingEnabled,
    use1mContext: automation.use1mContext ?? repo.defaultUse1mContext,
    fastMode: automation.fastMode ?? repo.defaultFastMode,
  };
  return (
    <SettingsSection title="Model" bodyVariant="list">
      <SettingsToggleRow
        title="Provider and model"
        action={
          <ModelSelectWithTraits
            value={model}
            options={options}
            onValueChange={(next) => commit({ model: next })}
            traits={traits}
            onTraitsChange={(partial) =>
              commit({
                reasoningLevel: partial.effortLevel,
                thinkingEnabled: partial.thinkingEnabled,
                use1mContext: partial.use1mContext,
                fastMode: partial.fastMode,
              })
            }
            accounts={accounts.options}
            accountId={automation.providerAccountId ?? null}
            onAccountChange={(id) =>
              commit({ providerAccountId: accounts.resolveId(id) ?? null })
            }
          />
        }
      />
    </SettingsSection>
  );
}
