export const DONE_LABELS = { markDone: "Mark as Done", reopen: "Reopen" } as const;

export function sessionDoneCopy(done: boolean): {
  success: string;
  failure: string;
} {
  return done
    ? { success: "Session marked Done", failure: "Couldn't mark the session Done" }
    : { success: "Session reopened", failure: "Couldn't reopen the session" };
}
