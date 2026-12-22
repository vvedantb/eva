import { isSessionSidebarActive } from "@/routes/_repo/$owner/$repo/sessions/_utils/sessionReadOnly";

export interface SessionTabLike {
  archived?: boolean;
}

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
