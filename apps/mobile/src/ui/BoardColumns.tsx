import { EVA_THEME } from "@eva/shared/evaTheme";
import { withAlpha } from "@vvedantb/native-ui/theme";
import type { ComponentType, ReactNode } from "react";
import type { IconProps } from "@tabler/icons-react-native";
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
 * One `BoardScroller` column: a muted rounded panel with a header over
 * `children`, a vertical list that scrolls on its own (`nestedScrollEnabled`).
 * The header is the web `KanbanColumn` badge: an outlined pill in the
 * status `appearance` (icon, text colour, fill) with the label and count,
 * and an optional `trailing` action at the far end.
 */
export function BoardColumn({
  label,
  count,
  appearance,
  accessibilityLabel,
  trailing,
  children,
}: {
  appearance: { icon: ComponentType<IconProps>; text: string; bg: string };
  label: string;
  count: string;
  accessibilityLabel: string;
  trailing?: ReactNode;
  children: ReactNode;
}) {
  const theme = EVA_THEME[useScheme()];
  const columnWidth = useColumnWidth();
  const Icon = appearance.icon;
  return (
    <View
      accessibilityLabel={accessibilityLabel}
      className="rounded-xl"
      style={{ width: columnWidth, backgroundColor: withAlpha(theme.muted, 0.4) }}
    >
      <View className="min-h-11 flex-row items-center justify-between py-2 pl-2">
        <View
          className="flex-row items-center gap-1.5 rounded-md border px-2 py-1"
          style={{ backgroundColor: appearance.bg, borderColor: theme.border }}
        >
          <Icon size={14} color={appearance.text} />
          <Text className="font-instrument-sans-medium text-xs" style={{ color: appearance.text }}>
            {label}
          </Text>
          <Text className="font-instrument-sans text-xs" style={{ color: withAlpha(theme.foreground, 0.5), fontVariant: ["tabular-nums"] }}>
            {count}
          </Text>
        </View>
        {trailing}
      </View>
      {children}
    </View>
  );
}
