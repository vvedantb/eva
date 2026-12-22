import type { Doc } from "../_generated/dataModel";

export type RunEmail = NonNullable<Doc<"automationRuns">["email"]>;

/** Whether the last attempt ended with a known list of people it missed. */
export function canResendRunEmail(email: RunEmail): boolean {
  return (
    (email.status === "sent" || email.status === "failed") &&
    email.undeliveredUserIds !== undefined &&
    email.undeliveredUserIds.length > 0
  );
}
