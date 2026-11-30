import type { AIModel, StoredModelTraits } from "@eva/backend";
import type { useAvailableAiModels } from "@/lib/hooks/useAvailableAiModels";
import { ModelSelectWithTraits } from "@/lib/components/ModelSelectWithTraits";
import { buttonVariants, SettingsField } from "@vvedantb/ui";

type ModelFieldState = Pick<
  ReturnType<typeof useAvailableAiModels>,
  "model" | "options"
>;

export function ConfigModelField({
  label,
  disabled,
  state,
  traits,
  onValueChange,
  onTraitsChange,
}: {
  label: string;
  disabled?: boolean;
  state: ModelFieldState;
  traits: StoredModelTraits;
  onValueChange: (model: AIModel) => void;
  onTraitsChange: (partial: StoredModelTraits) => void;
}) {
  return (
    <SettingsField label={label}>
      <ModelSelectWithTraits
        value={state.model}
        options={state.options}
        disabled={disabled}
        onValueChange={onValueChange}
        traits={traits}
        onTraitsChange={onTraitsChange}
        className={buttonVariants({
          variant: "outline",
          shape: "rounded",
          className: "h-9 w-full min-w-0 justify-start text-sm [&>span]:flex-1",
        })}
      />
    </SettingsField>
  );
}
