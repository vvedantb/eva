/**
 * The views of a rail section with a board (Sessions, Projects): List, Board
 * and (Projects only) Timeline; `RAIL_SECTION_VIEWS` lists each section's.
 * Web drops List (its sidebar is the list, see `SIDEBAR_RAIL_VIEWS`). Each
 * section saves its choice per device under `railViewStorageKey`.
 */
export const RAIL_VIEWS = ["list", "board", "timeline"] as const;
export type RailView = (typeof RAIL_VIEWS)[number];

export const RAIL_VIEW_LABELS: Record<RailView, string> = {
  list: "List",
  board: "Board",
  timeline: "Timeline",
};

export type RailViewSection = "sessions" | "projects";

export const RAIL_SECTION_VIEWS: Record<RailViewSection, readonly RailView[]> =
  {
    sessions: ["list", "board"],
    projects: ["list", "board", "timeline"],
  };

export function railViewStorageKey(section: RailViewSection): string {
  return `eva:${section}-rail-view`;
}

/** Whether `section` has `view`, as a narrowing check on a stored string. */
export function isSectionRailView(
  section: RailViewSection,
  value: string,
): value is RailView {
  return RAIL_SECTION_VIEWS[section].some((view) => view === value);
}
