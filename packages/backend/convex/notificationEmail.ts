"use node";

import { getEvaBaseUrl } from "./_env/webAppUrl";
import { randomUUID } from "node:crypto";
import { v } from "convex/values";
import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { sendEmail } from "./email";
import { buildNotificationDigestHtml } from "./emailTemplates";

/**
 * Sends the instant notification email for a user, debounced via the scheduler
 * delay in createNotification. It re-reads the user's unread, not-yet-emailed,
 * high-signal notifications at send time, so anything read in-app during the
 * delay is silently skipped and a burst collapses into a single email. It
 * claims the rows before sending, so the other sends of the burst (and the
 * digest) skip them. A single
 * item leads with its own title; multiple are summarised by count. Marking the
 * items emailed keeps the daily digest from repeating them.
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
    const token = randomUUID();
    const claimed = await ctx.runMutation(internal.notifications.claimForEmail, {
      notificationIds: data.notifications.map((n) => n.id),
      token,
    });
    const notifications = data.notifications.filter((n) =>
      claimed.includes(n.id),
    );
    if (notifications.length === 0) return null;

    const appUrl = getEvaBaseUrl();
    const count = notifications.length;
    const [first] = notifications;

    let subject: string;
    let heading: string | undefined;
    if (count === 1 && first !== undefined) {
      subject = first.title;
      heading = "New activity";
    } else {
      subject = `You have ${count} new notifications`;
      heading = undefined;
    }

    const html = buildNotificationDigestHtml({
      recipientName: data.name,
      appUrl,
      notifications,
      heading,
    });

    await sendEmail({ to: data.email, subject, html });
    await ctx.runMutation(internal.notifications.markEmailed, {
      notificationIds: claimed,
      token,
    });
    return null;
  },
});
