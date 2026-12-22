import type { ThemeAppearance } from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { navigationTheme as kitNavigationTheme } from "@vvedantb/native-ui/expo-router";
import type { Theme } from "expo-router";
import { useColorScheme } from "nativewind";
import { useThemeMode } from "@/settings/themeMode";

export type Scheme = ThemeAppearance;

export const XS_TRACKING = 0.06;

export function useScheme(): Scheme {
  const mode = useThemeMode();
  if (useColorScheme().colorScheme !== "dark") return "light";
  return mode === "neutral" ? "neutral" : "dark";
}

export function navigationTheme(scheme: Scheme): Theme {
  const theme = EVA_THEME[scheme];
  return kitNavigationTheme(scheme === "light" ? "light" : "dark", {
    colors: {
      background: theme.background,
      card: theme.card,
      text: theme.foreground,
      border: theme.border,
    },
  });
}

export function textColor(
  scheme: Scheme,
  tone: "foreground" | "muted" = "foreground",
) {
  return { color: EVA_THEME[scheme][tone === "muted" ? "mutedForeground" : "foreground"] };
}
