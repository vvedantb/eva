import { SESSION_BOARD_COPY } from "@eva/shared/sessionBoard";
import { IconLayoutKanban } from "@tabler/icons-react-native";
import { PROMPT_INPUT_CHIP, PromptInputChip } from "@vvedantb/native-ui/ai";
import { FOOTER_CHIP, useFooterChipColor } from "@/chat/ComposerFooter";

export function AddToBoardChip({ onPress }: { onPress: () => void }) {
  const color = useFooterChipColor();
  return (
    <PromptInputChip
      icon={<IconLayoutKanban size={PROMPT_INPUT_CHIP.iconSize} color={color} />}
      label={SESSION_BOARD_COPY.add.label}
      chevron={false}
      {...FOOTER_CHIP}
      color={color}
      accessibilityLabel={SESSION_BOARD_COPY.add.label}
      onPress={onPress}
    />
  );
}
