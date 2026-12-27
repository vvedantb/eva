import { v } from "convex/values";
import { internal } from "../_generated/api";
import { internalMutation } from "../_generated/server";
import { syncInboxEmail } from "../_automations/email";

export const backfillInboxEmails = internalMutation({
  args: {},
  returns: v.boolean(),
  handler: async ctx => {
    const automation = await ctx.db.query("automations")
      .withIndex("by_send_email_inbox", q => q.eq("sendEmail", true).eq("inboxEmail", undefined))
      .first();
    if (!automation) return false;
    await syncInboxEmail(ctx, automation._id);
    await ctx.scheduler.runAfter(100, internal.migrations.backfillInboxEmails, {});
    return true;
  },
});

export const backfillInboxProjects = internalMutation({
  args: {},
  returns: v.number(),
  handler: async ctx => {
    const projects = await ctx.db.query("projects")
      .withIndex("by_inbox_sources", q => q.eq("hasInboxSources", undefined))
      .take(4);
    for (const project of projects) {
      const [ask, retry] = await Promise.all([
        ctx.db.query("projectTaskReports").withIndex("by_project_state_kind", q =>
          q.eq("projectId", project._id).eq("state", "open").eq("kind", "ask"),
        ).first(),
        ctx.db.query("sessions").withIndex("by_project_retries", q =>
          q.eq("projectId", project._id).gt("coordinatorRetries", undefined),
        ).first(),
      ]);
      await ctx.db.patch(project._id, { hasInboxSources: Boolean(ask || retry) });
    }
    if (projects.length === 4) {
      await ctx.scheduler.runAfter(100, internal.migrations.backfillInboxProjects, {});
    }
    return projects.length;
  },
});
