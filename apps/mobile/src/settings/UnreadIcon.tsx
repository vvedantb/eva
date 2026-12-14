import { EVA_THEME } from "@eva/shared/evaTheme";
import type { IconProps } from "@tabler/icons-react-native";
import type { ComponentType } from "react";
import { useLargerText } from "@vvedantb/native-ui/theme";
import { View } from "react-native";
import { useScheme } from "@/ui/theme";

/** A Settings row's icon with the web's unread dot at its top right (What's New's `ChangelogUnreadDot`). */
export function UnreadIcon({ icon: Icon, unread }: { icon: ComponentType<IconProps>; unread: boolean }) {
  const theme = EVA_THEME[useScheme()];
  const largerText = useLargerText();
  return (
    <View accessibilityLabel={unread ? "Unread" : undefined}>
      <Icon size={largerText ? 26 : 22} color={theme.foreground} />
      {unread ? (
        <View className="absolute -right-0.5 -top-0.5 size-2 rounded-full" style={{ backgroundColor: theme.primary }} />
      ) : null}
    </View>
  );
}
