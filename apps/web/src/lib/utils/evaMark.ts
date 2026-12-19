import type { ThemeAppearance } from "@/lib/hooks/useThemeMode";

export {
  EVA_STAR_PATH,
  EVA_STAR_VIEWBOX,
  EVA_STAR_INK,
  EVA_DISC_STAR_TRANSFORM,
} from "@eva/shared/evaMark";
import {
  EVA_DISC_STAR_TRANSFORM,
  EVA_STAR_INK,
  EVA_STAR_PATH,
} from "@eva/shared/evaMark";

const FAVICON_SURFACE: Record<ThemeAppearance, string> = {
  light: "#FFFFFF",
  dark: "#FFFFFF",
  neutral: "#FFFFFF",
};

export const SHELL_COLOR: Record<ThemeAppearance, string> = {
  light: "#F5F5F5",
  dark: "#060606",
  neutral: "#222325",
};

const DISC_CX = 256;
const DISC_CY = 256;
const DISC_R = 256;
const BADGE_CENTER = 340;
const BADGE_CUTOUT_RADIUS = 210;
const BADGE_RADIUS = 198;

function badgeFontSize(label: string): number {
  if (label.length >= 3) return 180;
  if (label.length === 2) return 290;
  return 400;
}

function markGroup(surface: string): string {
  return (
    `<circle cx="${DISC_CX}" cy="${DISC_CY}" r="${DISC_R}" fill="${surface}"/>` +
    `<path d="${EVA_STAR_PATH}" transform="${EVA_DISC_STAR_TRANSFORM}" fill="${EVA_STAR_INK}"/>`
  );
}

function badgeGroup(label: string, fill: string, fg: string): string {
  return (
    `<circle cx="${BADGE_CENTER}" cy="${BADGE_CENTER}" r="${BADGE_CUTOUT_RADIUS}" fill="#060606"/>` +
    `<circle cx="${BADGE_CENTER}" cy="${BADGE_CENTER}" r="${BADGE_RADIUS}" fill="${fill}"/>` +
    `<text x="${BADGE_CENTER}" y="${BADGE_CENTER}" text-anchor="middle" dominant-baseline="central" font-family="system-ui, -apple-system, sans-serif" font-weight="700" font-size="${badgeFontSize(label)}" fill="${fg}">${label}</text>`
  );
}

export function formatBadgeLabel(count: number): string {
  return count > 99 ? "99+" : String(count);
}

export function evaMarkDataUri(
  appearance: ThemeAppearance,
  badgeLabel: string | null,
  badgeFill: string,
  badgeFg: string,
): string {
  const surface = FAVICON_SURFACE[appearance];
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">' +
    markGroup(surface) +
    (badgeLabel === null ? "" : badgeGroup(badgeLabel, badgeFill, badgeFg)) +
    "</svg>";
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
