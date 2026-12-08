/** A session marked done leaves the live lists; any other session is listed. */
export function isSessionSidebarActive(session: {
  archived?: boolean;
}): boolean {
  return session.archived !== true;
}

export { canSendSessionForReview } from "@eva/shared";
