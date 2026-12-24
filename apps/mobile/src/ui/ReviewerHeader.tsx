import { reviewGroupLabel, type ReviewGroup } from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { withAlpha } from "@vvedantb/native-ui/theme";
import { Text, View } from "react-native";
import { META_TEXT } from "@/quickTasks/QuickTaskRow";
import { useScheme } from "@/ui/theme";

export type ReviewerItem = { kind: "reviewer"; key: string; title: string; count: number; oldest: string };

/** The list row that heads the In Review cards that wait on one person. */
export function reviewerItem(
  group: ReviewGroup<unknown>,
  viewerId: string | undefined,
  nameOf: (userId: string) => string | undefined,
): ReviewerItem {
  return {
    kind: "reviewer",
    key: `waiting-on-${group.userId}`,
    count: group.rows.length,
    ...reviewGroupLabel(group, viewerId, nameOf, Date.now()),
  };
}

export function ReviewerHeader({ item: { title, count, oldest } }: { item: ReviewerItem }) {
  const muted = EVA_THEME[useScheme()].mutedForeground;
  return (
    <View className="flex-row items-baseline justify-between gap-2 px-1 pt-1.5">
      <Text numberOfLines={1} className="font-instrument-sans-medium min-w-0 flex-1" style={{ ...META_TEXT, fontWeight: "500", color: muted }}>
        {`${title}  `}
        <Text style={{ color: withAlpha(muted, 0.7), fontVariant: ["tabular-nums"] }}>{count}</Text>
      </Text>
      <Text className="font-instrument-sans" style={{ ...META_TEXT, color: withAlpha(muted, 0.7), fontVariant: ["tabular-nums"] }}>
        {oldest}
      </Text>
    </View>
  );
}
