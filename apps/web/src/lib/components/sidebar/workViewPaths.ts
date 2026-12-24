export const SESSIONS_BOARD_PATH = "/sessions/board";
export const PROJECTS_BOARD_PATH = "/projects/board";
export const PROJECTS_TIMELINE_PATH = "/projects/timeline";

/** The full-page views of the Work sidebar, first is the default. The sidebar itself is the list. */
export const WORK_VIEW_PATHS = [
  SESSIONS_BOARD_PATH,
  PROJECTS_BOARD_PATH,
  PROJECTS_TIMELINE_PATH,
] as const;

export type WorkViewPath = (typeof WORK_VIEW_PATHS)[number];

/** The view whose page `pathname` is; null on any other page. */
export function workViewAt(pathname: string): WorkViewPath | null {
  return (
    WORK_VIEW_PATHS.find(
      (path) => pathname === path || pathname === `${path}/`,
    ) ?? null
  );
}
