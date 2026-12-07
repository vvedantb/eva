/**
 * The Sessions rail's two views, web and phone: List (your sessions across
 * apps) and Board (one app's quick tasks by status). The choice is saved per
 * device under `SESSIONS_RAIL_VIEW_STORAGE_KEY`.
 */
export const SESSIONS_RAIL_VIEWS = ["list", "board"] as const;
export type SessionsRailView = (typeof SESSIONS_RAIL_VIEWS)[number];

export const SESSIONS_RAIL_VIEW_LABELS: Record<SessionsRailView, string> = {
  list: "List",
  board: "Board",
};

export const SESSIONS_RAIL_VIEW_STORAGE_KEY = "eva:sessions-rail-view";

export function isSessionsRailView(value: string): value is SessionsRailView {
  return SESSIONS_RAIL_VIEWS.some((view) => view === value);
}
