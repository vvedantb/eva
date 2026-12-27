import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconChevronRight } from "@tabler/icons-react-native";
import { withAlpha } from "@vvedantb/native-ui/theme";
import type { ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { useScheme } from "@/ui/theme";

export function FoldBandHeader({
  label,
  count,
  noun,
  open,
  onToggle,
  trailing,
}: {
  label: string;
  count: number | string;
  noun: string;
  open: boolean;
  onToggle: () => void;
  trailing?: ReactNode;
}) {
  const theme = EVA_THEME[useScheme()];
  const muted = theme.mutedForeground;
  return (
    <View className="flex-row items-center rounded-lg" style={{ backgroundColor: withAlpha(theme.muted, 0.6) }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${count} ${Number(count) === 1 ? noun : `${noun}s`}`}
        accessibilityState={{ expanded: open }}
        onPress={onToggle}
        className="min-h-11 flex-1 flex-row items-center gap-1.5 px-2 active:opacity-70"
      >
        <Text className="font-instrument-sans text-xs" style={{ color: muted }}>
          {label}
        </Text>
        <Text className="font-instrument-sans text-xs" style={{ color: withAlpha(muted, 0.6), fontVariant: ["tabular-nums"] }}>
          {count}
        </Text>
        <View style={open ? { transform: [{ rotate: "90deg" }] } : undefined}>
          <IconChevronRight size={12} color={muted} />
        </View>
      </Pressable>
      {trailing}
    </View>
  );
}

export function FoldFooter({ open, count, empty }: { open: boolean; count: number; empty: string }) {
  const muted = EVA_THEME[useScheme()].mutedForeground;
  if (open && count === 0) {
    return (
      <Text className="font-instrument-sans mb-1 py-4 text-center text-xs" style={{ color: muted }}>
        {empty}
      </Text>
    );
  }
  return <View className={open ? "mb-1 pb-1.5" : "mb-1"} />;
}

export function CardGap() {
  return <View className="h-2" />;
}
