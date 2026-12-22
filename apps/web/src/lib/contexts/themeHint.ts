import type { ThemeMode } from "@/lib/hooks/useThemeMode";

export const CUSTOM_THEME_HINT_KEY = "eva-custom-theme-hint";

type ThemeHint = {
  accentColor?: string;
  radius?: string;
  fontFamily?: string;
  letterSpacing?: string;
  appearance?: "light" | "neutral" | "dark";
  mode?: ThemeMode;
};

function getStringProp(value: object, key: string): string | undefined {
  if (!(key in value)) return undefined;
  const prop = Reflect.get(value, key);
  return typeof prop === "string" ? prop : undefined;
}

function isAppearance(
  value: string | undefined,
): value is "light" | "neutral" | "dark" {
  return value === "light" || value === "neutral" || value === "dark";
}

function isMode(value: string | undefined): value is ThemeMode {
  return isAppearance(value) || value === "system";
}

function readThemeHint(): ThemeHint {
  try {
    const raw = localStorage.getItem(CUSTOM_THEME_HINT_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      Array.isArray(parsed)
    ) {
      return {};
    }
    const appearance = getStringProp(parsed, "appearance");
    const mode = getStringProp(parsed, "mode");
    return {
      accentColor: getStringProp(parsed, "accentColor"),
      radius: getStringProp(parsed, "radius"),
      fontFamily: getStringProp(parsed, "fontFamily"),
      letterSpacing: getStringProp(parsed, "letterSpacing"),
      ...(isAppearance(appearance) ? { appearance } : {}),
      ...(isMode(mode) ? { mode } : {}),
    };
  } catch {
    return {};
  }
}

function writeThemeHint(patch: ThemeHint) {
  try {
    localStorage.setItem(
      CUSTOM_THEME_HINT_KEY,
      JSON.stringify({ ...readThemeHint(), ...patch }),
    );
  } catch {
  }
}

export function writeThemeAppearanceHint(
  appearance: "light" | "neutral" | "dark",
  mode: ThemeMode,
) {
  writeThemeHint({ appearance, mode });
}

export function readThemeHintSeed(): {
  mode: ThemeMode | undefined;
  appearance: "light" | "neutral" | "dark" | undefined;
} {
  const hint = readThemeHint();
  return { mode: hint.mode, appearance: hint.appearance };
}

export function writeCustomThemeHint(fields: {
  accentColor: string;
  radius: string;
  fontFamily: string;
  letterSpacing: string;
}) {
  writeThemeHint(fields);
}
