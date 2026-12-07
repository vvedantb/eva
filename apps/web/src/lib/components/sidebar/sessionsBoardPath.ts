import type { SessionsRailView } from "@eva/shared/sessionsRailView";

/** Where the Board view lives: cross-app, under Sessions. */
export const SESSIONS_BOARD_PATH = "/sessions/board";

export function isSessionsBoardPath(pathname: string): boolean {
  return (
    pathname === SESSIONS_BOARD_PATH || pathname === `${SESSIONS_BOARD_PATH}/`
  );
}

/** The rail's Sessions tile opens the view used last. */
export function sessionsRailHref(view: SessionsRailView): string {
  return view === "board" ? SESSIONS_BOARD_PATH : "/sessions";
}
