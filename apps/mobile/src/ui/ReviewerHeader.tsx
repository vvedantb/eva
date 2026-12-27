import { reviewGroupLabel, type ReviewGroup } from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconChevronRight } from "@tabler/icons-react-native";
import { withAlpha } from "@vvedantb/native-ui/theme";
import { Pressable, Text, View } from "react-native";
import { META_TEXT } from "@/quickTasks/QuickTaskRow";
import { useScheme } from "@/ui/theme";

export type ReviewerItem = { kind: "reviewer"; key: string; title: string; count: number; oldest: string; open: boolean };

/** The list row that heads the In Review cards that wait on one person. */
export function reviewerItem(
  group: ReviewGroup<unknown>,
  viewerId: string | undefined,
  nameOf: (userId: string) => string | undefined,
  open: boolean,
): ReviewerItem {
  return {
    kind: "reviewer",
    key: `waiting-on-${group.userId}`,
    count: group.rows.length,
    open,
    ...reviewGroupLabel(group, viewerId, nameOf, Date.now()),
  };
}

export function ReviewerHeader({ item: { title, count, oldest, open }, onToggle }: { item: ReviewerItem; onToggle: () => void }) {
  const muted = EVA_THEME[useScheme()].mutedForeground;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${count} ${count === 1 ? "item" : "items"}, ${oldest}`}
      accessibilityState={{ expanded: open }}
      onPress={onToggle}
      className="min-h-11 flex-row items-center justify-between gap-2 px-1 active:opacity-70"
    >
      <View className="min-w-0 flex-1 flex-row items-center gap-1.5">
        <Text numberOfLines={1} className="font-instrument-sans-medium shrink" style={{ ...META_TEXT, fontWeight: "500", color: muted }}>
          {title}
        </Text>
        <Text className="font-instrument-sans-medium" style={{ ...META_TEXT, fontWeight: "500", color: withAlpha(muted, 0.7), fontVariant: ["tabular-nums"] }}>
          {count}
        </Text>
        <View style={open ? { transform: [{ rotate: "90deg" }] } : undefined}>
          <IconChevronRight size={12} color={muted} />
        </View>
      </View>
      <Text className="font-instrument-sans" style={{ ...META_TEXT, color: withAlpha(muted, 0.7), fontVariant: ["tabular-nums"] }}>
        {oldest}
      </Text>
    </Pressable>
  );
}
