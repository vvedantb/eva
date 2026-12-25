"use node";

import { requiredEnv } from "@vvedantb/server";
import { getEvaBaseUrl } from "./_env/webAppUrl";
import { v } from "convex/values";
import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { sendEmail } from "./email";
import { renderAutomationEmail } from "./_automations/email";
import {
  changelogVoteHmacMessage,
  type ChangelogFeedback,
} from "./_changelog/entry";
import { hmacSha256Hex } from "./_shared/hmac";

async function changelogFeedbackUrlBuilder(
  runId: string,
  userId: string,
): Promise<(feedback: ChangelogFeedback) => string> {
  const sig = await hmacSha256Hex(
    requiredEnv("ENCRYPTION_KEY"),
    changelogVoteHmacMessage(runId, userId),
  );
  const base = `${requiredEnv("CONVEX_SITE_URL")}/api/changelog/vote`;
  return (feedback) => {
    const params = new URLSearchParams({ run: runId, user: userId, sig });
    params.set("vote", feedback.vote);
    if ("itemIndex" in feedback) params.set("item", String(feedback.itemIndex));
    return `${base}?${params}`;
  };
}

/**
 * Delivers a run's `sending` email to its recipients (`getRunForEmail`) and
 * records the outcome. Scheduled once per attempt, by the mutation that marks
 * the email sending (auto-send, a reviewed draft or a resend). A failed send is logged and skipped
 * so it does not abort the batch.
 */
export const sendAutomationEmail = internalAction({
  args: {
    runId: v.id("automationRuns"),
    attempt: v.number(),
    reachedSomeone: v.boolean(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const run = await ctx.runQuery(internal.automations.getRunForEmail, {
      runId: args.runId,
    });
    if (!run) return null;

    const { recipients } = run;
    const undeliveredUserIds: Id<"users">[] = [];
    const failures: string[] = [];
    for (const recipient of recipients) {
      try {
        const html = renderAutomationEmail({
          automationTitle: run.automationTitle,
          body: run.body,
          publishedAt: run.publishedAt,
          videoPath: run.videoPath,
          appUrl: getEvaBaseUrl(),
          recipientName: recipient.name,
          feedbackUrl: await changelogFeedbackUrlBuilder(
            args.runId,
            recipient.userId,
          ),
        });
        await sendEmail({ to: recipient.email, subject: run.subject, html });
      } catch (error) {
        undeliveredUserIds.push(recipient.userId);
        failures.push(`${recipient.email}: ${String(error)}`);
      }
    }

    console.log(
      `Automation email (${run.automationTitle}): ${recipients.length - failures.length} sent, ${failures.length} failed of ${recipients.length} recipients.`,
    );
    if (failures.length > 0) {
      console.error(`Automation email failures:\n${failures.join("\n")}`);
    }
    const reachedNobody =
      !args.reachedSomeone && undeliveredUserIds.length === recipients.length;
    await ctx.runMutation(internal.automations.finishRunEmail, {
      runId: args.runId,
      attempt: args.attempt,
      outcome:
        failures.length === 0
          ? { status: "sent" }
          : {
              status: reachedNobody ? "failed" : "sent",
              undeliveredUserIds,
            },
    });
    return null;
  },
});
