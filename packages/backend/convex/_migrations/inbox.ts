import { buildInboxScope } from "../_inboxScope";
import { pagedReader, readAllPages, READ_PAGE_SIZE } from "../_shared/readLimits";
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
      .withIndex("by_inbox_unindexed", q => q.eq("inboxIndexed", undefined))
      .take(8);
    for (const project of projects) {
      if (project.hasInboxSources !== false) {
        const [asks, retries] = await Promise.all([
          readAllPages(cursor => pagedReader(ctx.db).query("projectTaskReports")
            .withIndex("by_project_state_kind", q =>
              q.eq("projectId", project._id).eq("state", "open").eq("kind", "ask"))
            .paginate({ cursor, numItems: READ_PAGE_SIZE })),
          readAllPages(cursor => pagedReader(ctx.db).query("sessions")
            .withIndex("by_project_retries", q =>
              q.eq("projectId", project._id).gt("coordinatorRetries", undefined))
            .paginate({ cursor, numItems: READ_PAGE_SIZE })),
        ]);
        const ids = new Set(retries.map(session => session._id));
        const missing = asks.flatMap(ask =>
          ask.sessionId && !ids.has(ask.sessionId) ? [ask.sessionId] : []);
        const sessions = await Promise.all(missing.map(id => ctx.db.get(id)));
        for (const session of sessions) {
          if (session?.projectId === project._id) ids.add(session._id);
        }
        for (const id of ids) await ctx.db.patch(id, { inboxProjectRepoId: project.repoId });
      }
      await ctx.db.patch(project._id, { inboxIndexed: true, hasInboxSources: undefined });
    }
    if (projects.length === 8) {
      await ctx.scheduler.runAfter(100, internal.migrations.backfillInboxProjects, {});
    }
    return projects.length;
  },
});

export const refreshInboxScope = internalMutation({
  args: { userId: v.id("users") },
  returns: v.null(),
  handler: async (ctx, { userId }) => {
    await buildInboxScope(ctx.db, userId);
    return null;
  },
});

export const backfillInboxScopes = internalMutation({
  args: { cursor: v.optional(v.string()) },
  returns: v.number(),
  handler: async (ctx, args) => {
    const users = await ctx.db.query("users").paginate({ cursor: args.cursor ?? null, numItems: 32 });
    for (const user of users.page) {
      if (user.clerkId) await ctx.scheduler.runAfter(0, internal.migrations.refreshInboxScope, { userId: user._id });
    }
    if (!users.isDone) {
      await ctx.scheduler.runAfter(200, internal.migrations.backfillInboxScopes, { cursor: users.continueCursor });
    }
    return users.page.length;
  },
});
