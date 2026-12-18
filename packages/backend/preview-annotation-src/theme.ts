import type { PreviewToolbarTheme } from "@eva/shared/previewFrameMessages";
import { ensurePreviewFontFace, withPreviewFont } from "@eva/shared/previewOverlay";
import { DARK_THEME, LIGHT_THEME } from "./themeFallback.generated";

export type ToolbarTheme = PreviewToolbarTheme;

let current: ToolbarTheme | null = null;

/** The theme Eva sent, or Eva's measured palette for the page's colour scheme. */
export function getTheme(): ToolbarTheme {
  if (current) return current;
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? DARK_THEME
    : LIGHT_THEME;
}

const listeners = new Set<() => void>();

/** Runs `listener` whenever Eva sends a new theme, so open surfaces repaint. */
export function onThemeChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setTheme(theme: ToolbarTheme): void {
  current = theme;
  for (const listener of listeners) listener();
}

/** Writes the theme onto `host` as the CSS variables both stylesheets read. */
export function applyTheme(host: HTMLElement, theme: ToolbarTheme): void {
  ensurePreviewFontFace();
  const vars: Record<string, string> = {
    "--font": withPreviewFont(theme.fontFamily),
    "--surface": theme.surface,
    "--surface-text": theme.surfaceText,
    "--bar-shadow": theme.barShadow,
    "--tip-shadow": theme.tipShadow,
    "--tip-radius": theme.tipRadius,
    "--idle-text": theme.idleText,
    "--hover-bg": theme.hoverBg,
    "--hover-text": theme.hoverText,
    "--active-bg": theme.activeBg,
    "--active-text": theme.activeText,
    "--badge-bg": theme.badgeBg,
    "--badge-text": theme.badgeText,
    "--destructive": theme.destructive,
    "--primary": theme.primary,
    "--popover": theme.popover,
    "--avatar-bg": theme.avatarBg,
    "--avatar-text": theme.avatarText,
  };
  for (const [name, value] of Object.entries(vars)) {
    host.style.setProperty(name, value);
  }
  host.style.colorScheme = theme.colorScheme;
}
