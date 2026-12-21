import type { RailView, RailViewSection } from "@eva/shared/railView";

export const SESSIONS_BOARD_PATH = "/sessions/board";
export const PROJECTS_BOARD_PATH = "/projects/board";
export const PROJECTS_TIMELINE_PATH = "/projects/timeline";

/**
 * The full-page views of a rail section on web, first is the default. The
 * sidebar is the list, so web has no List view (the phone keeps one).
 */
export const SIDEBAR_RAIL_VIEWS = {
  sessions: [{ view: "board", href: SESSIONS_BOARD_PATH }],
  projects: [
    { view: "board", href: PROJECTS_BOARD_PATH },
    { view: "timeline", href: PROJECTS_TIMELINE_PATH },
  ],
} as const satisfies Record<
  RailViewSection,
  readonly { view: Exclude<RailView, "list">; href: string }[]
>;

export type SidebarRailView =
  (typeof SIDEBAR_RAIL_VIEWS)[RailViewSection][number]["view"];

/** The page a rail section's view lives on; the section default if it has no such view. */
export function railViewHref(
  section: RailViewSection,
  view: SidebarRailView,
): string {
  const views = SIDEBAR_RAIL_VIEWS[section];
  return (views.find((entry) => entry.view === view) ?? views[0]).href;
}

/** The section view whose page `pathname` is; null on any other page. */
export function railViewAt(
  section: RailViewSection,
  pathname: string,
): SidebarRailView | null {
  return (
    SIDEBAR_RAIL_VIEWS[section].find(
      ({ href }) => pathname === href || pathname === `${href}/`,
    )?.view ?? null
  );
}
