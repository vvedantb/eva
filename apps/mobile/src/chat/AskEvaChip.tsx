import { api } from "@eva/backend";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { ASK_EVA_LABEL } from "@eva/shared/replyTriage";
import { IconEva } from "@vvedantb/native-ui/brand";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation } from "convex/react";
import { Pressable, Text } from "react-native";
import { useScheme } from "@/ui/theme";

/**
 * Under a message Jev thought Eva could help with but nobody asked her
 * (`offersAskEva`), as the web `AskEvaChip`: a tap wakes Eva on that
 * message, as if it had `@Eva`.
 */
export function AskEvaChip({ messageId }: { messageId: string }) {
  const theme = EVA_THEME[useScheme()];
  const askEva = useMutation(api.replyTriage.askEva);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={ASK_EVA_LABEL}
      onPress={() => {
        askEva({ messageId }).catch(() => toast.error("Couldn't ask Eva"));
      }}
      hitSlop={6}
      className="mt-1 h-8 flex-row items-center gap-1.5 self-start rounded-full px-3 active:opacity-70"
      style={{ backgroundColor: theme.muted }}
    >
      <IconEva title="Eva" size={14} />
      <Text className="font-instrument-sans-medium text-xs" style={{ color: theme.foreground, fontWeight: "500" }}>
        {ASK_EVA_LABEL}
      </Text>
    </Pressable>
  );
}
