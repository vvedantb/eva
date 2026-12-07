import { EVA_THEME } from "@eva/shared/evaTheme";
import { withAlpha } from "@vvedantb/native-ui/theme";
import type { ReactNode } from "react";
import { ScrollView, Text, useWindowDimensions, View } from "react-native";
import { useScheme } from "@/ui/theme";

const BOARD_GAP = 8;

function useColumnWidth(): number {
  return Math.round(useWindowDimensions().width * 0.82);
}

/**
 * A phone kanban (project Tasks, the Sessions Board): columns side by side
 * in a horizontal scroller that snaps one column at a time, each column 82%
 * of the screen wide so the next one peeks in.
 */
export function BoardScroller({ children }: { children: ReactNode }) {
  const columnWidth = useColumnWidth();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      snapToInterval={columnWidth + BOARD_GAP}
      decelerationRate="fast"
      contentContainerStyle={{ gap: BOARD_GAP, paddingHorizontal: 12, paddingBottom: 24 }}
      className="flex-1"
    >
      {children}
    </ScrollView>
  );
}

/**
 * One `BoardScroller` column: a muted rounded panel with a header (label,
 * count, optional `trailing` action) over `children`, a vertical list that
 * scrolls on its own (`nestedScrollEnabled`).
 */
export function BoardColumn({
  label,
  count,
  accessibilityLabel,
  trailing,
  children,
}: {
  label: string;
  count: string;
  accessibilityLabel: string;
  trailing?: ReactNode;
  children: ReactNode;
}) {
  const theme = EVA_THEME[useScheme()];
  const columnWidth = useColumnWidth();
  return (
    <View
      accessibilityLabel={accessibilityLabel}
      className="rounded-xl"
      style={{ width: columnWidth, backgroundColor: withAlpha(theme.muted, 0.4) }}
    >
      <View className="min-h-11 flex-row items-center gap-1.5 pl-3">
        <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
          {label}
        </Text>
        <Text
          className="flex-1 font-instrument-sans text-xs"
          style={{ color: withAlpha(theme.mutedForeground, 0.6), fontVariant: ["tabular-nums"] }}
        >
          {count}
        </Text>
        {trailing}
      </View>
      {children}
    </View>
  );
}
