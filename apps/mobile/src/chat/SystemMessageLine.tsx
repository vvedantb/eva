import { VIEW_MESSAGE_LABEL } from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { Markdown } from "@vvedantb/native-ui/markdown";
import { useState, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { useScheme } from "@/ui/theme";

/**
 * The centered muted line that stands in for a message no person typed, as
 * the web `SystemMessageLine`: who sent it, then "View message".
 */
export function SystemMessageLine({ children, onView }: { children: ReactNode; onView: () => void }) {
  const theme = EVA_THEME[useScheme()];
  return (
    <Pressable
      onPress={onView}
      accessibilityRole="button"
      accessibilityLabel={VIEW_MESSAGE_LABEL}
      hitSlop={8}
      className="max-w-full flex-row items-center gap-1.5 self-center px-2 py-1"
    >
      {children}
      <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
        ·
      </Text>
      <Text className="font-instrument-sans-medium text-xs" style={{ color: theme.foreground }}>
        {VIEW_MESSAGE_LABEL}
      </Text>
    </Pressable>
  );
}

/** A system line's sender text. */
export function SystemMessageLabel({ children, strong = false }: { children: ReactNode; strong?: boolean }) {
  const theme = EVA_THEME[useScheme()];
  return (
    <Text
      numberOfLines={1}
      className={`${strong ? "font-instrument-sans-medium" : "font-instrument-sans"} shrink text-xs`}
      style={{ color: theme.mutedForeground }}
    >
      {children}
    </Text>
  );
}

/**
 * A system-sent message with no screen of its own (Manager Ave's agent
 * updates): "View message" opens the text under the line.
 */
export function ExpandingSystemMessageLine({ label, content }: { label: string; content: string }) {
  const theme = EVA_THEME[useScheme()];
  const [expanded, setExpanded] = useState(false);
  return (
    <View className="gap-1">
      <SystemMessageLine onView={() => setExpanded((open) => !open)}>
        <SystemMessageLabel>{label}</SystemMessageLabel>
      </SystemMessageLine>
      {expanded ? (
        <View className="rounded-2xl px-3 py-2" style={{ backgroundColor: theme.secondary }}>
          <Markdown>{content}</Markdown>
        </View>
      ) : null}
    </View>
  );
}
