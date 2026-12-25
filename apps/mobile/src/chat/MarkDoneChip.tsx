import { DONE_LABELS } from "@eva/shared";
import { IconCheck } from "@tabler/icons-react-native";
import { PROMPT_INPUT_CHIP, PromptInputChip } from "@vvedantb/native-ui/ai";
import { FOOTER_CHIP, useFooterChipColor } from "@/chat/ComposerFooter";

export function MarkDoneChip({ onMarkDone }: { onMarkDone: () => void }) {
  const color = useFooterChipColor();
  return (
    <PromptInputChip
      icon={<IconCheck size={PROMPT_INPUT_CHIP.iconSize} color={color} />}
      label={DONE_LABELS.markDone}
      chevron={false}
      {...FOOTER_CHIP}
      color={color}
      accessibilityLabel={DONE_LABELS.markDone}
      onPress={onMarkDone}
    />
  );
}
