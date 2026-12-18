import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import {
  SIMPLE_VIEW_MODEL_LADDER,
  snapToSimpleViewLadder,
  type AIModel,
  type StoredModelTraits,
} from "@eva/backend";
import { ModelPicker } from "@vvedantb/ui";
import type { ModelPickerProps } from "@vvedantb/ui";
import { modelPickerTraits } from "@/lib/components/ModelTraitsMenu";

type ModelSelectWithTraitsProps = Omit<
  ModelPickerProps<AIModel>,
  "traits" | "simpleLadder" | "simpleLadderSnap"
> & {
  traits: StoredModelTraits;
  onTraitsChange: (partial: StoredModelTraits) => void;
};

export function ModelSelectWithTraits({
  value,
  traits,
  onTraitsChange,
  ...selectProps
}: ModelSelectWithTraitsProps) {
  const simpleModelPicker = useSimpleViewPart("modelPicker");
  return (
    <ModelPicker
      {...selectProps}
      value={value}
      traits={simpleModelPicker ? null : modelPickerTraits(value, traits, onTraitsChange)}
      simpleLadder={simpleModelPicker ? SIMPLE_VIEW_MODEL_LADDER : undefined}
      simpleLadderSnap={simpleModelPicker ? snapToSimpleViewLadder(value) : undefined}
    />
  );
}
