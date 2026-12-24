import { api } from "@eva/backend";
import { threadLatestAnswerText } from "@eva/shared";
import { compactRelativeTime } from "@eva/shared/dates";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconMessages } from "@tabler/icons-react-native";
import { useQuery } from "convex/react";
import { Pressable, Text, View } from "react-native";
import { useScheme } from "@/ui/theme";

export function ThreadSummary({
  rootId,
  replyCount,
  lastReplyAt,
  className,
  showAnswer = false,
  onPress,
}: {
  rootId: string;
  replyCount: number;
  lastReplyAt?: number;
  className?: string;
  /** Adds Eva's newest answer in one line, for a preview comment in the chat. */
  showAnswer?: boolean;
  onPress: () => void;
}) {
  const theme = EVA_THEME[useScheme()];
  const unread = useQuery(api.threads.readState, { rootId })?.unread ?? 0;
  const answer = useQuery(api.threads.latestAnswer, showAnswer ? { rootId } : "skip");
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      className={`flex-row items-center gap-1 py-1 ${className ?? ""}`}
      hitSlop={8}
    >
      <IconMessages size={14} color={theme.primary} />
      <Text className="font-instrument-sans-medium text-xs" style={{ color: theme.primary }}>
        {replyCount === 1 ? "1 reply" : `${replyCount} replies`}
      </Text>
      {lastReplyAt !== undefined ? (
        <Text className="text-xs" style={{ color: theme.mutedForeground, fontVariant: ["tabular-nums"] }}>
          {compactRelativeTime(lastReplyAt)}
        </Text>
      ) : null}
      {unread > 0 ? (
        <View className="ml-1 rounded-full px-1.5" style={{ backgroundColor: theme.mention }}>
          <Text
            className="font-instrument-sans-medium text-xs"
            style={{ color: theme.mentionForeground, fontVariant: ["tabular-nums"] }}
          >
            {unread} new
          </Text>
        </View>
      ) : null}
      {answer ? (
        <Text numberOfLines={1} className="ml-1 min-w-0 shrink text-xs" style={{ color: theme.mutedForeground }}>
          {threadLatestAnswerText(answer)}
        </Text>
      ) : null}
    </Pressable>
  );
}
