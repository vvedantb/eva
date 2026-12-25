"use node";

import { getEvaBaseUrl } from "./_env/webAppUrl";
import { v } from "convex/values";
import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { sendClaimedNotifications } from "./_notifications/sendClaimed";
import { buildNotificationDigestHtml } from "./emailTemplates";

/**
 * Sends the instant notification email for a user, debounced via the scheduler
 * delay in createNotification. It re-reads the user's unread, not-yet-emailed,
 * high-signal notifications at send time, so anything read in-app during the
 * delay is silently skipped and a burst collapses into a single email. A single
 * item leads with its own title; multiple are summarised by count. Taking the
 * items first keeps an overlapping email or the daily digest from repeating them.
 */
export const sendUnreadForUser = internalAction({
  args: { userId: v.id("users") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const data = await ctx.runQuery(
      internal.notifications.getUnreadEmailableForUser,
      { userId: args.userId },
    );
    if (!data) return null;

    const appUrl = getEvaBaseUrl();
    await sendClaimedNotifications(ctx, data.notifications, (notifications) => {
      const [first] = notifications;
      const single = notifications.length === 1 ? first : undefined;
      return {
        to: data.email,
        subject:
          single?.title ?? `You have ${notifications.length} new notifications`,
        html: buildNotificationDigestHtml({
          recipientName: data.name,
          appUrl,
          notifications,
          heading: single === undefined ? undefined : "New activity",
        }),
      };
    });
    return null;
  },
});
