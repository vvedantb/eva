export const SANDBOX_TABS = [
  "properties",
  "preview",
  "browser",
  "editor",
  "computer",
  "review",
  "files",
  "prd",
  "designs",
  "artifacts",
  "documents",
  "replies",
  "routines",
] as const;
export type SandboxTab = (typeof SANDBOX_TABS)[number];

const LEGACY_SANDBOX_TAB_SLUGS = ["terminal", "desktop", "diffs", "pr", "agents", "task"];

export const RESERVED_APP_TAB_SLUGS: ReadonlySet<string> = new Set([
  ...SANDBOX_TABS,
  ...LEGACY_SANDBOX_TAB_SLUGS,
]);

export function slugifyAppTabName(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function appTabNameError(name: string, takenSlugs: ReadonlySet<string>, ownSlug?: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return null;
  const slug = slugifyAppTabName(trimmed);
  if (!slug) return "Name must contain letters or numbers";
  if (RESERVED_APP_TAB_SLUGS.has(slug)) return `"${trimmed}" is reserved for a built-in tab`;
  if (slug !== ownSlug && takenSlugs.has(slug)) return "A tab with this name already exists";
  return null;
}

export function parseAppTabPort(raw: string): number | null {
  const port = parseInt(raw.trim(), 10);
  return Number.isNaN(port) || port <= 0 || port > 65535 ? null : port;
}
