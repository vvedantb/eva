import { isSessionSidebarActive } from "@/routes/_repo/$owner/$repo/sessions/_utils/sessionReadOnly";

export interface SessionTabLike {
  archived?: boolean;
}

/**
 * Active tabs = not done. Done menu = the archived query's rows. A session
 * is done only when someone marks it; a merged or closed PR leaves it live.
 */
export function partitionSessionsForChromeTabs<
  TActive extends SessionTabLike,
  TArchived extends SessionTabLike,
>(
  nonArchived: TActive[],
  archived: TArchived[],
): { active: TActive[]; archivedMenu: TArchived[] } {
  return {
    active: nonArchived.filter(isSessionSidebarActive),
    archivedMenu: archived,
  };
}
