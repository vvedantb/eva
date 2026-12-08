import { DONE_LABELS, settledPrLabel } from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconCheck } from "@tabler/icons-react-native";
import { Button } from "@vvedantb/native-ui/primitives";
import { withAlpha } from "@vvedantb/native-ui/theme";
import { Text, View } from "react-native";
import { useScheme } from "@/ui/theme";

/**
 * The web `SettledPrBar` above a live session's composer once its PRs are
 * all merged or closed: says so, with Mark as Done (no confirm; the toast
 * offers Undo).
 */
export function SettledPrBar({
  archived,
  prState,
  onMarkDone,
}: {
  archived: boolean;
  prState: string | undefined;
  onMarkDone: () => void;
}) {
  const theme = EVA_THEME[useScheme()];
  const label = settledPrLabel({ archived, prState });
  if (label === undefined) return null;
  return (
    <View
      className="mx-3 mb-2 flex-row items-center gap-2 rounded-2xl px-3 py-1.5"
      style={{ backgroundColor: withAlpha(theme.muted, 0.3) }}
    >
      <Text numberOfLines={1} className="font-instrument-sans min-w-0 flex-1 text-xs" style={{ color: theme.mutedForeground }}>
        {label}
      </Text>
      <Button
        size="sm"
        variant="ghost"
        fullWidth={false}
        leftIcon={<IconCheck size={14} color={theme.foreground} />}
        onPress={onMarkDone}
      >
        {DONE_LABELS.markDone}
      </Button>
    </View>
  );
}
