import { IconDots } from "@tabler/icons-react-native";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { palette, tokens, withAlpha } from "@vvedantb/native-ui/theme";
import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
import { type Scheme, useScheme } from "@/ui/theme";

export function segmentTrough(scheme: Scheme): string {
  return scheme === "light" ? palette.default.light : EVA_THEME[scheme].card;
}

export function headerButtonSurface(scheme: Scheme): { backgroundColor: string; borderColor: string } {
  const kit = scheme === "light" ? "light" : "dark";
  return {
    backgroundColor: tokens.color.surface[kit],
    borderColor: kit === "dark" ? tokens.color.hairline.dark : withAlpha(tokens.color.white, 0.4),
  };
}

export function HeaderRail({ children }: { children: ReactNode }) {
  const scheme = useScheme();
  return (
    <View className="shrink-0 flex-row items-center rounded-full" style={{ backgroundColor: segmentTrough(scheme) }}>
      {children}
    </View>
  );
}

export function HeaderMoreButton({ label, onPress }: { label: string; onPress: () => void }) {
  const muted = EVA_THEME[useScheme()].mutedForeground;
  return (
    <HeaderRail>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={onPress}
        className="h-11 w-11 items-center justify-center rounded-full active:opacity-70"
      >
        <IconDots size={16} color={muted} />
      </Pressable>
    </HeaderRail>
  );
}
