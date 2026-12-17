/** Builtin sandbox tab URL segments (`/sessions/$numId/$sandboxTab`). */
export const SANDBOX_TABS = [
  "preview",
  "browser",
  "editor",
  "computer",
  "review",
  "files",
  "agents",
  "prd",
  "designs",
  "artifacts",
  "documents",
  "replies",
] as const;
export type SandboxTab = (typeof SANDBOX_TABS)[number];

const LEGACY_SANDBOX_TAB_SLUGS = ["terminal", "desktop", "diffs", "pr"];

/** Builtin sandbox URL segments that custom tab slugs must not collide with. */
export const RESERVED_APP_TAB_SLUGS: ReadonlySet<string> = new Set([
  ...SANDBOX_TABS,
  ...LEGACY_SANDBOX_TAB_SLUGS,
]);

/**
 * Turns a custom tab display name into a URL segment (e.g. "Supabase Studio" →
 * "supabase-studio"). Empty string means the name has no usable characters.
 */
export function slugifyAppTabName(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Why a custom tab name cannot be used, or null when it can (or is blank).
 * `ownSlug` is the slug of the tab being renamed, so keeping its own name passes.
 */
export function appTabNameError(name: string, takenSlugs: ReadonlySet<string>, ownSlug?: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return null;
  const slug = slugifyAppTabName(trimmed);
  if (!slug) return "Name must contain letters or numbers";
  if (RESERVED_APP_TAB_SLUGS.has(slug)) return `"${trimmed}" is reserved for a built-in tab`;
  if (slug !== ownSlug && takenSlugs.has(slug)) return "A tab with this name already exists";
  return null;
}

/** A custom tab's port from text input, or null when it is not 1–65535. */
export function parseAppTabPort(raw: string): number | null {
  const port = parseInt(raw.trim(), 10);
  return Number.isNaN(port) || port <= 0 || port > 65535 ? null : port;
}
