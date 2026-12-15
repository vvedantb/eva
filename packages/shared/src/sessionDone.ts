/** The Mark as Done and Reopen labels, shared by session and project menus. */
export const DONE_LABELS = { markDone: "Mark as Done", reopen: "Reopen" } as const;

/** The toasts after a session's Mark as Done or Reopen, on the web and the phone. */
export function sessionDoneCopy(done: boolean): {
  success: string;
  failure: string;
} {
  return done
    ? { success: "Session marked Done", failure: "Couldn't mark the session Done" }
    : { success: "Session reopened", failure: "Couldn't reopen the session" };
}
