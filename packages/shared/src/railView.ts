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

export function isSectionRailView(
  section: RailViewSection,
  value: string,
): value is RailView {
  return RAIL_SECTION_VIEWS[section].some((view) => view === value);
}
