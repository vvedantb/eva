import { DONE_LABELS, settledPrLabel } from "@eva/shared";
import { IconCheck } from "@tabler/icons-react-native";
import { PROMPT_INPUT_CHIP, PromptInputChip } from "@vvedantb/native-ui/ai";
import { FOOTER_CHIP, useFooterChipColor } from "@/chat/ComposerFooter";

export function SettledPrChip({
  archived,
  prState,
  onMarkDone,
}: {
  archived: boolean;
  prState: string | undefined;
  onMarkDone: () => void;
}) {
  const color = useFooterChipColor();
  const label = settledPrLabel({ archived, prState });
  if (label === undefined) return null;
  return (
    <PromptInputChip
      icon={<IconCheck size={PROMPT_INPUT_CHIP.iconSize} color={color} />}
      label={DONE_LABELS.markDone}
      chevron={false}
      {...FOOTER_CHIP}
      color={color}
      accessibilityLabel={`${label}. ${DONE_LABELS.markDone}`}
      onPress={onMarkDone}
    />
  );
}
