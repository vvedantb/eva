import { EVA_THEME } from "@eva/shared/evaTheme";
import { Text } from "react-native";
import { timeAgo } from "@/ui/format";
import { useScheme, XS_TRACKING } from "@/ui/theme";

export function RowTime({ at }: { at: number }) {
  return <RowText>{timeAgo(at)}</RowText>;
}

/** The muted text at the end of a list row. */
export function RowText({ children }: { children: string }) {
  const muted = EVA_THEME[useScheme()].mutedForeground;
  return (
    <Text
      className="font-instrument-sans text-xs"
      style={{ color: muted, letterSpacing: XS_TRACKING, fontVariant: ["tabular-nums"] }}
    >
      {children}
    </Text>
  );
}
