import { EVA_THEME } from "@eva/shared/evaTheme";
import { Text } from "react-native";
import { useScheme } from "@/ui/theme";

/** A status section's plain heading in the Sessions and Projects lists (Needs you, Working, ...), as the web `SidebarSectionLabel`. */
export function SectionLabel({ label }: { label: string }) {
  const muted = EVA_THEME[useScheme()].mutedForeground;
  return (
    <Text accessibilityRole="header" className="font-instrument-sans px-4 pb-1 pt-3 text-xs" style={{ color: muted }}>
      {label}
    </Text>
  );
}
