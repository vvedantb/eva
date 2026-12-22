export type ThemeMode = "light" | "dark" | "neutral" | "system";

export type ThemeAppearance = "light" | "dark" | "neutral";

export function isThemeMode(value: string): value is ThemeMode {
  return (
    value === "light" ||
    value === "dark" ||
    value === "neutral" ||
    value === "system"
  );
}

export function themeAppearance(
  mode: ThemeMode,
  system: "light" | "dark",
): ThemeAppearance {
  return mode === "system" ? system : mode;
}
