import type { ComputerApp } from "@eva/shared/computerApps";
import { COMPUTER_COPY } from "@eva/shared/computers";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconAlertTriangle } from "@vvedantb/native-ui/icons";
import { Text, View } from "react-native";
import { useScheme } from "@/ui/theme";

/** What the agent can do in a chat that works on a computer itself, or why it cannot start there now. */
export function ComputerControlNote({ computer }: { computer: ComputerApp }) {
  const theme = EVA_THEME[useScheme()];
  return (
    <View
      accessibilityRole="alert"
      className="mt-2 flex-row items-center gap-2 rounded-xl px-3 py-2"
      style={{ backgroundColor: theme.warningBg }}
    >
      <IconAlertTriangle size={14} color={theme.warning} />
      <Text className="font-instrument-sans min-w-0 flex-1 text-xs" style={{ color: theme.foreground }}>
        {computer.blocked === null ? COMPUTER_COPY.control(computer.name) : `${computer.name}: ${computer.blocked}`}
      </Text>
    </View>
  );
}
