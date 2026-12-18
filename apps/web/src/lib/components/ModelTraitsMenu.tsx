import {
  getModelTraits,
  getReasoningLevelLabel,
  resolveTraitsForDisplay,
  type AIModel,
  type StoredModelTraits,
} from "@eva/backend";
import type { ModelPickerTraits } from "@vvedantb/ui";

export function modelPickerTraits(
  model: AIModel,
  traits: StoredModelTraits,
  onChange: (partial: StoredModelTraits) => void,
): ModelPickerTraits {
  const config = getModelTraits(model);
  const display = resolveTraitsForDisplay(model, traits);
  return {
    config,
    effortLevel: display.effortLevel,
    thinkingEnabled: display.thinkingEnabled,
    use1mContext: display.use1mContext,
    fastMode: display.fastMode,
    getLevelLabel: getReasoningLevelLabel,
    onEffortLevelChange: (level) => {
      const match = config.reasoning?.levels.find((entry) => entry === level);
      if (match) onChange({ effortLevel: match });
    },
    onThinkingEnabledChange: (thinkingEnabled) => onChange({ thinkingEnabled }),
    onUse1mContextChange: (use1mContext) => onChange({ use1mContext }),
    onFastModeChange: (fastMode) => onChange({ fastMode }),
  };
}
