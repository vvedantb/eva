import { EVA_THEME } from "@eva/shared/evaTheme";
import { Text } from "react-native";
import { timeAgo } from "@/ui/format";
import { useScheme, XS_TRACKING } from "@/ui/theme";

/** The trailing "5m" on a list row (sessions and projects). */
export function RowTime({ at }: { at: number }) {
  const muted = EVA_THEME[useScheme()].mutedForeground;
  return (
    <Text
      className="font-instrument-sans text-xs"
      style={{ color: muted, letterSpacing: XS_TRACKING, fontVariant: ["tabular-nums"] }}
    >
      {timeAgo(at)}
    </Text>
  );
}
