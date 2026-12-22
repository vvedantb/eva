export const DONE_LABELS = { markDone: "Mark as Done", reopen: "Reopen" } as const;

export function sessionDoneCopy(done: boolean): {
  success: string;
  failure: string;
} {
  return done
    ? { success: "Session marked Done", failure: "Couldn't mark the session Done" }
    : { success: "Session reopened", failure: "Couldn't reopen the session" };
}

export function settledPrLabel(session: {
  archived: boolean;
  prState: string | undefined;
}): string | undefined {
  if (session.archived) return undefined;
  if (session.prState === "merged") return "PR merged";
  if (session.prState === "closed") return "PR closed";
  return undefined;
}
