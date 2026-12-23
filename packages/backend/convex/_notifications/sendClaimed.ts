"use node";

import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import type { ActionCtx } from "../_generated/server";
import { sendEmail, type SendEmailPayload } from "../email";

/**
 * Emails the notifications that no other email has taken yet, and puts them
 * back if the send fails. False when there was nothing left to send.
 */
export async function sendClaimedNotifications<
  T extends { id: Id<"notifications"> },
>(
  ctx: Pick<ActionCtx, "runMutation">,
  notifications: T[],
  buildEmail: (claimed: T[]) => SendEmailPayload,
): Promise<boolean> {
  const notificationIds = await ctx.runMutation(
    internal.notifications.claimForEmail,
    { notificationIds: notifications.map((n) => n.id) },
  );
  if (notificationIds.length === 0) return false;
  try {
    await sendEmail(
      buildEmail(notifications.filter((n) => notificationIds.includes(n.id))),
    );
  } catch (error) {
    await ctx.runMutation(internal.notifications.releaseFromEmail, {
      notificationIds,
    });
    throw error;
  }
  return true;
}
