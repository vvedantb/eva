const light = {
  background: "#f4f5f6",
  foreground: "#09090b",
  card: "#ffffff",
  popover: "#ffffff",
  popoverForeground: "#09090b",
  primary: "#09090b",
  primaryForeground: "#fafafa",
  secondary: "#eaebec",
  surfaceSecondary: "#efefef",
  secondaryForeground: "#17191b",
  segmentActive: "#ffffff",
  muted: "#efeff0",
  mutedForeground: "#646567",
  accent: "#f4f4f5",
  accentForeground: "#18181b",
  mention: "#2563eb1f",
  mentionForeground: "#1d4ed8",
  mentionSelf: "#2563eb38",
  destructive: "#ff373c",
  destructiveForeground: "#fcfcfc",
  success: "#15c964",
  warning: "#f5a523",
  warningBg: "#fff7ed",
  statusCodeReview: "#7e22ce",
  statusCodeReviewBar: "#c084fc",
  statusCodeReviewBg: "#e9d5ff",
  statusProgress: "#a16207",
  statusProgressBar: "#facc15",
  statusProgressBg: "#fef08a",
  statusBusinessReview: "#c2410c",
  statusBusinessReviewBar: "#fb923c",
  statusBusinessReviewBg: "#fed7aa",
  statusDone: "#15803d",
  statusDoneBar: "#4ade80",
  statusDoneBg: "#bbf7d0",
  statusCancelled: "#6b7280",
  statusCancelledBar: "#9ca3af",
  statusCancelledBg: "#e5e7eb",
  border: "#dddedf",
  input: "#dddedf",
  ring: "#09090b",
  cat1: "#486aa8",
  cat2: "#7860aa",
  cat3: "#367a76",
  cat4: "#966c2a",
  cat5: "#a05264",
  cat6: "#3e7a54",
  cat7: "#387096",
  cat8: "#a2603e",
} as const;

const dark = {
  background: "#020202",
  foreground: "#fafafa",
  card: "#101010",
  popover: "#101010",
  popoverForeground: "#fafafa",
  primary: "#fafafa",
  primaryForeground: "#09090b",
  secondary: "#202020",
  surfaceSecondary: "#242323",
  secondaryForeground: "#fcfcfc",
  segmentActive: "#474747",
  muted: "#1a1a1a",
  mutedForeground: "#9fa0a2",
  accent: "#141414",
  accentForeground: "#f4f4f5",
  mention: "#60a5fa2e",
  mentionForeground: "#93c5fd",
  mentionSelf: "#60a5fa4d",
  destructive: "#db3b3e",
  destructiveForeground: "#fcfcfc",
  success: "#15c964",
  warning: "#f7b750",
  warningBg: "#2f2314",
  statusCodeReview: "#c084fc",
  statusCodeReviewBar: "#a855f7",
  statusCodeReviewBg: "#3b1a59",
  statusProgress: "#facc15",
  statusProgressBar: "#f59e0b",
  statusProgressBg: "#47320c",
  statusBusinessReview: "#fb923c",
  statusBusinessReviewBar: "#f97316",
  statusBusinessReviewBg: "#4e270e",
  statusDone: "#4ade80",
  statusDoneBar: "#22c55e",
  statusDoneBg: "#173a24",
  statusCancelled: "#9ca3af",
  statusCancelledBar: "#6b7280",
  statusCancelledBg: "#374151",
  border: "#242424",
  input: "#242424",
  ring: "#fafafa",
  cat1: "#8aa5d6",
  cat2: "#aa98d6",
  cat3: "#78b0ac",
  cat4: "#caa060",
  cat5: "#d28e9e",
  cat6: "#7eb290",
  cat7: "#80acc8",
  cat8: "#d49876",
} as const;

const neutral = {
  ...dark,
  background: "#222325",
  foreground: "#fafafa",
  card: "#303134",
  popover: "#303134",
  popoverForeground: "#fafafa",
  secondary: "#444548",
  surfaceSecondary: "#3a3b3e",
  secondaryForeground: "#fcfcfc",
  segmentActive: "#444548",
  muted: "#3a3b3e",
  mutedForeground: "#9fa0a2",
  destructiveForeground: "#fcfcfc",
  border: "#4e4f52",
  input: "#4e4f52",
} as const;

/**
 * Eva's web theme colours (apps/web/src/globals.css: the light, dark and
 * `.dark.neutral` blocks), as hex, so the mobile app can paint with the same
 * values. Neutral is dark-family: the web sets `class="dark neutral"`. Keep in
 * step with globals.css; the names follow its CSS variables.
 */
export type EvaThemeScheme = "light" | "dark" | "neutral";

/** One scheme's colours, by the web's CSS variable names. */
export type EvaThemeColors = { -readonly [Key in keyof typeof light]: string };

const BASE_THEME: Record<EvaThemeScheme, EvaThemeColors> = { light, dark, neutral };

export const EVA_THEME: Record<EvaThemeScheme, EvaThemeColors> = {
  light: { ...light },
  dark: { ...dark },
  neutral: { ...neutral },
};

/** An accent for one family: the web `ACCENT_COLORS` entry's `light` or `dark` half. */
export type EvaAccentColors = { primary: string; foreground: string; accent: string; accentFg: string };

/**
 * The user's custom accent (the web `applyCustomThemeVars`): its brand fill
 * and text become `primary`, `primaryForeground` and `ring`, its soft fill and
 * text `accent` and `accentForeground`; the light half paints light, the dark
 * half dark and neutral. `undefined` (the zinc default) restores the base
 * colours. It changes `EVA_THEME` in place, so readers repaint on their next
 * render.
 */
export function applyEvaAccent(accent: { light: EvaAccentColors; dark: EvaAccentColors } | undefined): void {
  for (const scheme of ["light", "dark", "neutral"] satisfies EvaThemeScheme[]) {
    const base = BASE_THEME[scheme];
    const half = accent === undefined ? undefined : scheme === "light" ? accent.light : accent.dark;
    const colors = EVA_THEME[scheme];
    colors.primary = half?.primary ?? base.primary;
    colors.primaryForeground = half?.foreground ?? base.primaryForeground;
    colors.ring = half?.primary ?? base.ring;
    colors.accent = half?.accent ?? base.accent;
    colors.accentForeground = half?.accentFg ?? base.accentForeground;
  }
}

/**
 * The new session composer's aurora (web `eva-blob`, globals.css): Eva's brand
 * purple and blue (`--eva-brand-purple`, `--eva-brand-blue`) and the teal
 * `--chart-5`, the same in every scheme. Each blob is its tone at 22% fading
 * out, drifting on its own path and pace.
 */
export const EVA_AURORA = {
  purple: "#8b3fb8",
  blue: "#3b7dd8",
  teal: "#06b6d4",
  centreOpacity: 0.22,
};
