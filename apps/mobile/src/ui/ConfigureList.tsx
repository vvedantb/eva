import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconChevronRight } from "@tabler/icons-react-native";
import { Pressable, Text, View, type ViewStyle } from "react-native";
import type { ReactNode } from "react";
import { useScheme } from "@/ui/theme";

/** As the web `ConfigureSection`: a title (and optional action) above one rounded card of rows. */
export function ConfigureSection({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  const theme = EVA_THEME[useScheme()];
  const card: ViewStyle = { backgroundColor: theme.card };
  return (
    <View className="gap-2">
      <View className="min-h-9 flex-row items-center justify-between gap-3 px-1">
        <Text className="font-instrument-sans-medium text-sm" style={{ color: theme.foreground, fontWeight: "500" }}>
          {title}
        </Text>
        {action}
      </View>
      <View className="overflow-hidden rounded-2xl" style={card}>
        {children}
      </View>
    </View>
  );
}

/** The green or muted line under a row's name. */
export function ConfigureStatus({ status, tone, mono }: { status: string; tone: "success" | "muted"; mono?: boolean }) {
  const theme = EVA_THEME[useScheme()];
  return (
    <Text
      numberOfLines={1}
      className={mono ? "font-mono text-sm" : "font-instrument-sans text-sm"}
      style={{ color: tone === "success" ? theme.success : theme.mutedForeground }}
    >
      {status}
    </Text>
  );
}

/** As the web `ConfigureRow`: name, status line, and "Configure ›" when `configurable`. */
export function ConfigureRow({
  title,
  mono,
  status,
  tone,
  configurable,
  onPress,
  statusExtra,
}: {
  title: string;
  mono?: boolean;
  status: string;
  tone: "success" | "muted";
  configurable: boolean;
  onPress: () => void;
  statusExtra?: ReactNode;
}) {
  const theme = EVA_THEME[useScheme()];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${status}`}
      onPress={onPress}
      className="min-h-14 flex-row items-center gap-3 px-4 py-3 active:opacity-70"
    >
      <View className="min-w-0 flex-1">
        <Text
          numberOfLines={1}
          className={mono ? "font-mono text-sm" : "font-instrument-sans-medium text-sm"}
          style={{ color: theme.foreground, fontWeight: mono ? "400" : "500" }}
        >
          {title}
        </Text>
        <View className="flex-row items-center gap-2">
          <ConfigureStatus status={status} tone={tone} mono={mono} />
          {statusExtra}
        </View>
      </View>
      {configurable ? (
        <Text className="font-instrument-sans text-sm" style={{ color: theme.mutedForeground }}>
          Configure
        </Text>
      ) : null}
      <IconChevronRight size={16} color={theme.mutedForeground} />
    </Pressable>
  );
}
