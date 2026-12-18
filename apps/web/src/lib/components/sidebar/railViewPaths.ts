import {
  RAIL_SECTION_VIEWS,
  type RailView,
  type RailViewSection,
} from "@eva/shared/railView";

export const SESSIONS_BOARD_PATH = "/sessions/board";
export const PROJECTS_BOARD_PATH = "/projects/board";
export const PROJECTS_TIMELINE_PATH = "/projects/timeline";

const RAIL_VIEW_HREFS: Record<RailView, Record<RailViewSection, string>> = {
  list: { sessions: "/sessions", projects: "/projects" },
  board: { sessions: SESSIONS_BOARD_PATH, projects: PROJECTS_BOARD_PATH },
  timeline: { sessions: "/sessions", projects: PROJECTS_TIMELINE_PATH },
};

export function railViewHref(section: RailViewSection, view: RailView): string {
  return RAIL_VIEW_HREFS[view][section];
}

export function railViewAt(
  section: RailViewSection,
  pathname: string,
): RailView {
  return (
    RAIL_SECTION_VIEWS[section].find((view) => {
      const href = RAIL_VIEW_HREFS[view][section];
      return view !== "list" && (pathname === href || pathname === `${href}/`);
    }) ?? "list"
  );
}
