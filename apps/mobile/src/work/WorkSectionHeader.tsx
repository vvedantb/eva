import { WORK_SECTION_LABELS, type WorkSection } from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconLayoutKanban } from "@tabler/icons-react-native";
import { Pressable, Text, View } from "react-native";
import { useScheme } from "@/ui/theme";
import type { WorkView } from "@/work/workViews";

const SECTION_BOARDS: Partial<Record<WorkSection, WorkView>> = {
  projects: "projects",
  sessions: "board",
};

/** A section's heading in the Work list, as the web `WorkSectionHeader`: Projects and Sessions also open their board. */
export function WorkSectionHeader({ section, onViewChange }: { section: WorkSection; onViewChange: (view: WorkView) => void }) {
  const theme = EVA_THEME[useScheme()];
  const label = WORK_SECTION_LABELS[section];
  const board = SECTION_BOARDS[section];
  return (
    <View className="min-h-11 flex-row items-center justify-between px-4 pt-2">
      <Text accessibilityRole="header" className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
        {label}
      </Text>
      {board === undefined ? null : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${label} board`}
          onPress={() => onViewChange(board)}
          hitSlop={8}
          className="h-8 flex-row items-center gap-1.5 rounded-full px-3 active:opacity-70"
          style={{ backgroundColor: theme.muted }}
        >
          <IconLayoutKanban size={14} color={theme.foreground} />
          <Text className="font-instrument-sans-medium text-xs" style={{ color: theme.foreground, fontWeight: "500" }}>
            Board
          </Text>
        </Pressable>
      )}
    </View>
  );
}
