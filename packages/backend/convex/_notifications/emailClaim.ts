import type { Doc } from "../_generated/dataModel";

/**
 * A notification's email delivery: pending → claimed (one sender holds it
 * while it sends) → emailed. A claim older than EMAIL_CLAIM_TTL_MS counts as
 * pending again, so a crashed send retries. A reminder resets it to pending.
 */
export type EmailDelivery = "pending" | "claimed" | "emailed";

export const EMAIL_CLAIM_TTL_MS = 10 * 60 * 1000;

type DeliveryFields = Pick<
  Doc<"notifications">,
  "emailedAt" | "emailClaimToken" | "emailClaimedAt"
>;

export function emailDelivery(n: DeliveryFields, now: number): EmailDelivery {
  if (n.emailedAt !== undefined) return "emailed";
  if (
    n.emailClaimToken !== undefined &&
    n.emailClaimedAt !== undefined &&
    now - n.emailClaimedAt < EMAIL_CLAIM_TTL_MS
  ) {
    return "claimed";
  }
  return "pending";
}

export function claimEmailPatch(token: string, now: number): DeliveryFields {
  return { emailClaimToken: token, emailClaimedAt: now, emailedAt: undefined };
}

/** Only the sender holding the claim marks the row emailed. */
export function markEmailedPatch(
  n: DeliveryFields,
  token: string,
  now: number,
): DeliveryFields | null {
  if (n.emailedAt !== undefined || n.emailClaimToken !== token) return null;
  return { emailedAt: now, emailClaimToken: undefined, emailClaimedAt: undefined };
}

export const PENDING_EMAIL_PATCH: DeliveryFields = {
  emailedAt: undefined,
  emailClaimToken: undefined,
  emailClaimedAt: undefined,
};
