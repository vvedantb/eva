import type { PreviewToolbarTheme } from "@eva/shared/previewFrameMessages";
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

export function setTheme(theme: ToolbarTheme): void {
  current = theme;
}

/** Writes the theme onto `host` as the CSS variables both stylesheets read. */
export function applyTheme(host: HTMLElement, theme: ToolbarTheme): void {
  const vars: Record<string, string> = {
    "--font": theme.fontFamily,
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
    "--disc": theme.disc,
    "--destructive": theme.destructive,
    "--border": theme.border,
    "--primary": theme.primary,
    "--primary-text": theme.primaryText,
    "--field": theme.field,
    "--popover": theme.popover,
    "--muted": theme.muted,
    "--warning": theme.warning,
    "--input-border": theme.inputBorder,
    "--focus-border": theme.focusBorder,
    "--secondary-text": theme.secondaryText,
    "--avatar-bg": theme.avatarBg,
    "--avatar-text": theme.avatarText,
    "--tab-track": theme.tabTrack,
    "--tab-pill": theme.tabPill,
    "--input-bg": theme.inputBackground,
  };
  for (const [name, value] of Object.entries(vars)) {
    host.style.setProperty(name, value);
  }
  host.style.colorScheme = theme.colorScheme;
}

/**
 * Eva's own scrollbar (`globals.css`): thin, a muted thumb on no track. Each
 * injected shadow stylesheet starts with it, so it styles only Eva's surfaces
 * and never the previewed app's scrollbars.
 */
export const SCROLLBAR_CSS = `
* { scrollbar-width: thin; scrollbar-color: color-mix(in oklab, var(--muted) 35%, transparent) transparent; }
*:hover { scrollbar-color: color-mix(in oklab, var(--muted) 55%, transparent) transparent; }
*::-webkit-scrollbar { width: 8px; height: 8px; }
*::-webkit-scrollbar-track { background: transparent; }
*::-webkit-scrollbar-thumb { background: color-mix(in oklab, var(--muted) 32%, transparent); border: 2px solid transparent; border-radius: 999px; background-clip: padding-box; }
*::-webkit-scrollbar-thumb:hover { background: color-mix(in oklab, var(--muted) 52%, transparent); background-clip: padding-box; }
`;
