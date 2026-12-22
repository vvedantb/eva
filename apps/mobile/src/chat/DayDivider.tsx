import { formatClockTime, formatDayLabel } from "@eva/shared/dayLabel";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { META_TEXT_STYLE } from "@vvedantb/native-ui/ai";
import { withAlpha } from "@vvedantb/native-ui/theme";
import { Text, View } from "react-native";
import { useScheme } from "@/ui/theme";

export function DayDivider({ timestamp }: { timestamp: number }) {
  const scheme = useScheme();
  const day = formatDayLabel(timestamp);
  const time = formatClockTime(timestamp);
  const muted = EVA_THEME[scheme].mutedForeground;
  return (
    <View
      accessibilityRole="text"
      accessibilityLabel={`${day} ${time}`}
      className="flex-row justify-center gap-1 pb-1 pt-2"
    >
      <Text className="font-instrument-sans-medium" style={[META_TEXT_STYLE, { color: muted, fontWeight: "500" }]}>
        {day}
      </Text>
      <Text className="font-instrument-sans" style={[META_TEXT_STYLE, { color: withAlpha(muted, 0.7) }]}>
        {time}
      </Text>
    </View>
  );
}

export function NewDivider() {
  const primary = EVA_THEME[useScheme()].primary;
  return (
    <View accessibilityRole="text" accessibilityLabel="New messages" className="flex-row items-center gap-3 py-1">
      <View className="h-px flex-1" style={{ backgroundColor: withAlpha(primary, 0.3) }} />
      <Text className="font-instrument-sans-medium" style={[META_TEXT_STYLE, { color: primary, fontWeight: "500" }]}>
        NEW
      </Text>
      <View className="h-px flex-1" style={{ backgroundColor: withAlpha(primary, 0.3) }} />
    </View>
  );
}
