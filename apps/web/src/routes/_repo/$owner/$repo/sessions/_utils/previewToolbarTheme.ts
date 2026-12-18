import type { PreviewToolbarTheme } from "@eva/shared/previewFrameMessages";

function probe(className: string, text = "x"): HTMLElement {
  const element = document.createElement("div");
  element.className = className;
  element.textContent = text;
  element.style.cssText = "position:fixed;left:-9999px;top:0;pointer-events:none";
  return element;
}

/**
 * Reads Eva's resolved tokens for the preview toolbar by styling probe
 * elements with the classes the old in-app bar used, so the page-side toolbar
 * matches it in light and dark. Tailwind emits these classes because the
 * strings below are in the source. Call again when the theme changes.
 */
export function readPreviewToolbarTheme(): PreviewToolbarTheme {
  const surface = probe("bg-popover/95 text-foreground smooth-shadow-ring-lg");
  const tip = probe(
    "bg-popover/95 text-popover-foreground smooth-shadow-ring-md rounded-surface text-xs",
  );
  const idle = probe("text-muted-foreground");
  const hover = probe("bg-surface-secondary/60 text-foreground");
  const active = probe("bg-secondary text-primary");
  const badge = probe("bg-foreground text-background");
  const destructive = probe("text-destructive");
  const primary = probe("bg-primary");
  const popover = probe("bg-popover");
  const avatar = probe("bg-accent-soft text-accent-soft-foreground");
  const probes = [surface, tip, idle, hover, active, badge, destructive, primary, popover, avatar];
  document.body.append(...probes);
  try {
    const surfaceStyle = getComputedStyle(surface);
    const tipStyle = getComputedStyle(tip);
    const hoverStyle = getComputedStyle(hover);
    const activeStyle = getComputedStyle(active);
    const badgeStyle = getComputedStyle(badge);
    const avatarStyle = getComputedStyle(avatar);
    return {
      fontFamily: surfaceStyle.fontFamily,
      surface: surfaceStyle.backgroundColor,
      surfaceText: surfaceStyle.color,
      barShadow: surfaceStyle.boxShadow,
      tipShadow: tipStyle.boxShadow,
      tipRadius: tipStyle.borderRadius,
      idleText: getComputedStyle(idle).color,
      hoverBg: hoverStyle.backgroundColor,
      hoverText: hoverStyle.color,
      activeBg: activeStyle.backgroundColor,
      activeText: activeStyle.color,
      badgeBg: badgeStyle.backgroundColor,
      badgeText: badgeStyle.color,
      destructive: getComputedStyle(destructive).color,
      primary: getComputedStyle(primary).backgroundColor,
      popover: getComputedStyle(popover).backgroundColor,
      avatarBg: avatarStyle.backgroundColor,
      avatarText: avatarStyle.color,
      colorScheme: document.documentElement.classList.contains("dark")
        ? "dark"
        : "light",
    };
  } finally {
    for (const element of probes) element.remove();
  }
}
