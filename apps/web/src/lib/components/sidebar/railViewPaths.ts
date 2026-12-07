import type { RailView, RailViewSection } from "@eva/shared/railView";

export const SESSIONS_BOARD_PATH = "/sessions/board";
export const PROJECTS_BOARD_PATH = "/projects/board";

const RAIL_VIEW_HREFS: Record<RailViewSection, Record<RailView, string>> = {
  sessions: { list: "/sessions", board: SESSIONS_BOARD_PATH },
  projects: { list: "/projects", board: PROJECTS_BOARD_PATH },
};

/** The page a rail section's List or Board view lives on (cross-app). */
export function railViewHref(section: RailViewSection, view: RailView): string {
  return RAIL_VIEW_HREFS[section][view];
}

export function isRailBoardPath(
  section: RailViewSection,
  pathname: string,
): boolean {
  const board = RAIL_VIEW_HREFS[section].board;
  return pathname === board || pathname === `${board}/`;
}
