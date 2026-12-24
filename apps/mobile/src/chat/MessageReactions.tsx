import { EVA_THEME } from "@eva/shared/evaTheme";
import type { MessageReactionControl } from "@eva/shared/messageReactionMutations";
import { withAlpha } from "@vvedantb/native-ui/theme";
import { Pressable, Text, View } from "react-native";
import { useScheme } from "@/ui/theme";

/** The reactions on a message, one chip each. A tap adds or removes your own. */
export function MessageReactions({ reactions, className }: { reactions: MessageReactionControl; className?: string }) {
  const theme = EVA_THEME[useScheme()];
  if (reactions.groups.length === 0) return null;
  return (
    <View className={`flex-row flex-wrap gap-1 ${className ?? ""}`}>
      {reactions.groups.map((group) => (
        <Pressable
          key={group.key}
          accessibilityRole="button"
          accessibilityLabel={`${group.label}, ${group.by.length}`}
          accessibilityState={{ selected: group.mine }}
          hitSlop={8}
          onPress={() => reactions.onToggle(group.key)}
          className="h-7 flex-row items-center gap-1 rounded-full px-2 active:opacity-70"
          style={{ backgroundColor: group.mine ? withAlpha(theme.primary, 0.12) : theme.secondary }}
        >
          <Text className="text-sm">{group.emoji}</Text>
          <Text className="text-xs" style={{ color: group.mine ? theme.primary : theme.mutedForeground, fontVariant: ["tabular-nums"] }}>
            {group.by.length}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
