/**
 * The two views of a rail section with a board (Sessions, Projects), web and
 * phone: List and Board. Each section saves its choice per device under
 * `railViewStorageKey`.
 */
export const RAIL_VIEWS = ["list", "board"] as const;
export type RailView = (typeof RAIL_VIEWS)[number];

export const RAIL_VIEW_LABELS: Record<RailView, string> = {
  list: "List",
  board: "Board",
};

export type RailViewSection = "sessions" | "projects";

export function railViewStorageKey(section: RailViewSection): string {
  return `eva:${section}-rail-view`;
}

export function isRailView(value: string): value is RailView {
  return RAIL_VIEWS.some((view) => view === value);
}
