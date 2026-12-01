const GLOBAL_LABELS: Record<string, string> = {
  home: "Home",
  teams: "Teams",
  artifacts: "Artifacts",
  inbox: "Inbox",
  sessions: "Sessions",
  settings: "Settings",
  setup: "Setup",
  testing: "Testing",
};

const REPO_SECTION_LABELS: Record<string, string> = {
  automations: "Automations",
  docs: "Docs",
  drafts: "Drafts",
  inbox: "Inbox",
  projects: "Projects",
  "quick-tasks": "Quick tasks",
  reviews: "Reviews",
  sessions: "Sessions",
  settings: "Settings",
  stats: "Stats",
  "testing-arena": "Testing arena",
};

/**
 * Turns a teammate's `lastSeenPath` into a readable location, e.g.
 * `/acme/web/sessions/12` → "acme/web · Sessions". Returns null when there is
 * no path to describe, so callers can fall back to "Online".
 *
 * Deliberately segment-based rather than route-matched: a label only needs the
 * first segments of the pathname, so the query string is dropped.
 */
export function describeLocation(path?: string): string | null {
  if (!path) return null;
  const pathname = path.split("?")[0] ?? "";
  const segments = pathname.split("/").filter((segment) => segment.length > 0);
  const first = segments[0];
  if (first === undefined) return "Home";

  const global = GLOBAL_LABELS[first];
  if (global !== undefined) return global;

  const second = segments[1];
  if (second === undefined) return first;

  const repoLabel = `${first}/${second.replace(/--.*$/, "")}`;
  let sectionKey = segments[2];
  if (
    sectionKey !== undefined &&
    REPO_SECTION_LABELS[sectionKey] === undefined &&
    segments[3] !== undefined &&
    REPO_SECTION_LABELS[segments[3]] !== undefined
  ) {
    sectionKey = segments[3];
  }
  const section =
    sectionKey === undefined ? undefined : REPO_SECTION_LABELS[sectionKey];
  return section === undefined ? repoLabel : `${repoLabel} · ${section}`;
}
