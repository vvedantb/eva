export function isSessionSidebarActive(session: {
  archived?: boolean;
}): boolean {
  return session.archived !== true;
}

export { canSendSessionForReview } from "@eva/shared";
